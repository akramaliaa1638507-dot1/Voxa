import { useEffect, useMemo, useState } from 'react';
import { FilePlus2, Plus, Save, Trash2 } from 'lucide-react';
import { VoiceComposer } from './VoiceComposer.tsx';
import { OutputActionBar } from './OutputActionBar.tsx';
import { aiParseRealEstate } from '../lib/aiClient.ts';
import { speakTextWithGemini } from '../lib/audio.ts';
import { detectTextDirection, getScriptFontClass } from '../lib/languages.ts';
import { formatPropertyCardText } from '../lib/shareUtils.ts';
import { realEstateModule } from '../modules/builtin/realEstateModule.ts';
import type {
  ClientLeadRecord,
  LanguageOption,
  PropertyRecord,
  UserSettings,
} from '../types.ts';

interface RealEstateModeViewProps {
  properties: PropertyRecord[];
  leads: ClientLeadRecord[];
  settings: UserSettings;
  language: LanguageOption;
  selectedId?: string | null;
  onLanguageChange: (lang: LanguageOption) => void;
  onSaveProperty: (
    payload: Omit<PropertyRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<PropertyRecord>;
  onDeleteProperty: (id: string) => Promise<void>;
  onSaveLead: (
    payload: Omit<ClientLeadRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<ClientLeadRecord>;
  onDeleteLead: (id: string) => Promise<void>;
}

function emptyProperty(currency: string): Omit<PropertyRecord, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
} {
  return {
    recordKind: 'listing',
    title: '',
    dealType: 'sale',
    propertyType: 'House',
    location: '',
    size: '',
    bedrooms: '',
    price: 0,
    currency: currency || 'PKR',
    contactName: '',
    contactPhone: '',
    highlights: '',
    agreementBody: '',
    status: 'available',
    language: 'en',
    rawDictation: '',
  };
}

export function RealEstateModeView({
  properties,
  leads,
  settings,
  language,
  selectedId,
  onLanguageChange,
  onSaveProperty,
  onDeleteProperty,
  onSaveLead,
  onDeleteLead,
}: RealEstateModeViewProps) {
  const [tab, setTab] = useState<'listings' | 'matches'>('listings');
  const [draft, setDraft] = useState(() => emptyProperty(settings.defaultCurrency));
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Manual quick lead form
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadDeal, setLeadDeal] = useState<'sale' | 'rent'>('rent');
  const [leadLocation, setLeadLocation] = useState('');
  const [leadBudget, setLeadBudget] = useState('');

  useEffect(() => {
    if (!selectedId) return;
    const found = properties.find((p) => p.id === selectedId);
    if (found) setDraft(found);
  }, [selectedId, properties]);

  const handleVoiceParse = async (dictation: string) => {
    setIsParsing(true);
    setFeedback(null);
    try {
      const { result } = await aiParseRealEstate(
        dictation,
        language,
        settings.defaultCurrency || 'PKR',
        settings.agencyName,
      );

      if (result.mode === 'client_lead' && result.lead) {
        const savedLead = await onSaveLead({
          ...result.lead,
          currency: result.lead.currency || settings.defaultCurrency || 'PKR',
          language: result.detectedLanguage || 'en',
        });
        setTab('matches');
        const msg =
          result.assistantReply || `Saved client requirement for ${savedLead.clientName || 'client'}.`;
        setFeedback({ type: 'ok', text: msg });
        if (settings.handsFreeMode) {
          void speakTextWithGemini(msg, result.detectedLanguage || 'en', settings.preferredVoice).catch(
            () => {},
          );
        }
        return;
      }

      if (result.property) {
        const next = {
          ...emptyProperty(settings.defaultCurrency),
          ...result.property,
          currency: result.property.currency || settings.defaultCurrency || 'PKR',
          status: 'available' as const,
          language: result.detectedLanguage || 'en',
          rawDictation: dictation,
        };
        setDraft(next);
        setTab('listings');
        if (settings.handsFreeMode) {
          const saved = await onSaveProperty(next);
          setDraft(saved);
        }
        const msg =
          result.assistantReply || `Prepared ${next.recordKind.replace('_', ' ')}: ${next.title}.`;
        setFeedback({ type: 'ok', text: msg });
        if (settings.handsFreeMode) {
          void speakTextWithGemini(msg, result.detectedLanguage || 'en', settings.preferredVoice).catch(
            () => {},
          );
        }
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Parse failed.' });
      throw err;
    } finally {
      setIsParsing(false);
    }
  };

  const handleSave = async () => {
    if (!draft.title.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a title before saving.' });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      const saved = await onSaveProperty(draft);
      setDraft(saved);
      setFeedback({ type: 'ok', text: `Saved "${saved.title}".` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadName.trim()) return;
    await onSaveLead({
      clientName: leadName.trim(),
      clientPhone: leadPhone.trim(),
      dealType: leadDeal,
      propertyType: 'Any',
      preferredLocation: leadLocation.trim(),
      maxBudget: Number(leadBudget) || 0,
      minBedrooms: '',
      currency: settings.defaultCurrency || 'PKR',
      notes: '',
      language: 'en',
    });
    setLeadName('');
    setLeadPhone('');
    setLeadLocation('');
    setLeadBudget('');
  };

  const previewRecord: PropertyRecord = useMemo(
    () => ({
      ...draft,
      id: draft.id || 'preview',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [draft],
  );

  const shareText = useMemo(
    () => formatPropertyCardText(previewRecord, settings),
    [previewRecord, settings],
  );

  const matchedPairs = useMemo(() => {
    return leads.map((lead) => {
      const matches = properties.filter((p) => {
        if (p.recordKind !== 'listing') return false;
        if (p.dealType !== lead.dealType) return false;
        if (lead.maxBudget > 0 && p.price > lead.maxBudget * 1.15) return false;
        if (
          lead.preferredLocation.trim() &&
          !p.location.toLowerCase().includes(lead.preferredLocation.trim().toLowerCase())
        ) {
          return false;
        }
        return true;
      });
      return { lead, matches };
    });
  }, [leads, properties]);

  const docDir = detectTextDirection(
    draft.agreementBody || draft.highlights || draft.title,
    draft.language,
  );
  const docFont = getScriptFontClass(
    draft.agreementBody || draft.highlights || draft.title,
    draft.language,
  );

  return (
    <div className="space-y-8">
      <section className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
              Real Estate &amp; Property Dealer
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#8B97A6] mt-1">
              Create voice-based property cards, draft rent or sale agreements, match buyer/tenant leads, and share instantly via WhatsApp or PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraft(emptyProperty(settings.defaultCurrency));
              setTab('listings');
              setFeedback(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>New Listing</span>
          </button>
        </div>

        <VoiceComposer
          compact
          placeholder='Speak a property listing, rent/sale agreement, or buyer/tenant requirement in any language...'
          submitLabel="Generate"
          language={language}
          onLanguageChange={onLanguageChange}
          onSubmit={handleVoiceParse}
          isBusy={isParsing}
          examples={realEstateModule.examplePrompts}
        />

        {feedback && (
          <div
            className={`rounded-lg px-4 py-2.5 text-xs border ${
              feedback.type === 'ok'
                ? 'border-[#CCFBF1] dark:border-[#134E4A] bg-[#F0FDFA] dark:bg-[#0D2624] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2A1515] text-[#B91C1C] dark:text-[#FCA5A5]'
            }`}
            role="status"
          >
            {feedback.text}
          </div>
        )}

        <div className="flex items-center gap-2 border-b border-[#E2E6EC] dark:border-[#242C37]">
          <button
            type="button"
            onClick={() => setTab('listings')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'listings'
                ? 'border-[#0F766E] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'border-transparent text-[#64748B]'
            }`}
          >
            Listings &amp; Agreements ({properties.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('matches')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'matches'
                ? 'border-[#0F766E] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'border-transparent text-[#64748B]'
            }`}
          >
            Client Requirement Matcher ({leads.length})
          </button>
        </div>
      </section>

      {tab === 'listings' ? (
        <div className="space-y-8">
          <section className="grid xl:grid-cols-12 gap-8 items-start">
            <div className="no-print xl:col-span-7 rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-6 space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Document Type</span>
                  <select
                    value={draft.recordKind}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        recordKind: e.target.value as PropertyRecord['recordKind'],
                      }))
                    }
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-sm"
                  >
                    <option value="listing">Property Listing</option>
                    <option value="rent_agreement">Rent Agreement</option>
                    <option value="sale_agreement">Sale Agreement</option>
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Deal</span>
                  <select
                    value={draft.dealType}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, dealType: e.target.value as 'sale' | 'rent' }))
                    }
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-sm capitalize"
                  >
                    <option value="sale">Sale</option>
                    <option value="rent">Rent</option>
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Price / Rent ({draft.currency})</span>
                  <input
                    type="number"
                    min="0"
                    value={draft.price}
                    onChange={(e) => setDraft((p) => ({ ...p, price: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-sm font-mono tabular-nums"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">Title</span>
                <input
                  type="text"
                  dir={docDir}
                  value={draft.title}
                  onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. 5 Marla Brand New House for Sale"
                  className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm ${docFont}`}
                />
              </label>

              <div className="grid sm:grid-cols-3 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Location</span>
                  <input
                    type="text"
                    value={draft.location}
                    onChange={(e) => setDraft((p) => ({ ...p, location: e.target.value }))}
                    placeholder="Area / Society"
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Size</span>
                  <input
                    type="text"
                    value={draft.size}
                    onChange={(e) => setDraft((p) => ({ ...p, size: e.target.value }))}
                    placeholder="5 Marla / 1200 sqft"
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Bedrooms</span>
                  <input
                    type="text"
                    value={draft.bedrooms}
                    onChange={(e) => setDraft((p) => ({ ...p, bedrooms: e.target.value }))}
                    placeholder="e.g. 4"
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Contact Name</span>
                  <input
                    type="text"
                    value={draft.contactName}
                    onChange={(e) => setDraft((p) => ({ ...p, contactName: e.target.value }))}
                    placeholder={settings.agencyName}
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">WhatsApp / Phone</span>
                  <input
                    type="text"
                    value={draft.contactPhone}
                    onChange={(e) => setDraft((p) => ({ ...p, contactPhone: e.target.value }))}
                    placeholder={settings.agencyPhone || '923001234567'}
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
                  />
                </label>
              </div>

              {draft.recordKind === 'listing' ? (
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Highlights &amp; Description</span>
                  <textarea
                    rows={4}
                    dir={docDir}
                    value={draft.highlights}
                    onChange={(e) => setDraft((p) => ({ ...p, highlights: e.target.value }))}
                    className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm resize-y ${docFont}`}
                  />
                </label>
              ) : (
                <label className="space-y-1 block">
                  <span className="text-xs text-[#64748B]">Agreement Draft Text</span>
                  <textarea
                    rows={7}
                    dir={docDir}
                    value={draft.agreementBody}
                    onChange={(e) => setDraft((p) => ({ ...p, agreementBody: e.target.value }))}
                    className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm resize-y ${docFont}`}
                  />
                </label>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{draft.id ? 'Update' : 'Save'}</span>
                </button>
                <OutputActionBar
                  shareText={shareText}
                  whatsappPhone={draft.contactPhone}
                  printLabel="Print"
                  pdfLabel="Download PDF"
                  compact
                />
              </div>
            </div>

            {/* Live Property Card / Printable Agreement */}
            <div className="xl:col-span-5 print-only-root rounded-xl border border-[#D8DEE6] bg-white text-[#111827] p-7 space-y-4">
              <div className="border-b-2 border-[#0F766E] pb-3 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-[#0F766E]">
                    {draft.recordKind === 'listing'
                      ? `For ${draft.dealType} · ${draft.propertyType}`
                      : draft.recordKind.replace('_', ' ')}
                  </p>
                  <h3 className={`text-lg font-bold mt-1 ${docFont}`} dir={docDir}>
                    {draft.title || 'Property Title'}
                  </h3>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs text-[#64748B]">Agency</p>
                  <p className="text-xs font-semibold">{settings.agencyName || 'Voxa Estates'}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border-b border-[#E2E6EC] pb-3">
                <div>
                  <span className="text-[#64748B] block">Location</span>
                  <span className="font-medium">{draft.location || '—'}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Demand / Rent</span>
                  <span className="font-mono font-bold text-[#0F766E]">
                    {draft.currency} {Number(draft.price || 0).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Size</span>
                  <span className="font-medium">{draft.size || '—'}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Bedrooms</span>
                  <span className="font-medium">{draft.bedrooms || '—'}</span>
                </div>
              </div>

              <p
                dir={docDir}
                className={`text-xs leading-relaxed whitespace-pre-wrap text-[#334155] ${docFont}`}
              >
                {draft.recordKind === 'listing'
                  ? draft.highlights || 'Highlights will appear here for your WhatsApp property card.'
                  : draft.agreementBody || 'Agreement draft will appear here for formal printing.'}
              </p>

              {(draft.contactName || draft.contactPhone || settings.agencyPhone) && (
                <div className="pt-3 border-t border-[#E2E6EC] text-xs text-[#475569]">
                  Contact: <strong>{draft.contactName || settings.agencyName}</strong>{' '}
                  {draft.contactPhone || settings.agencyPhone}
                </div>
              )}
            </div>
          </section>

          <section className="no-print space-y-3">
            <h2 className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Saved Listings &amp; Agreements ({properties.length})
            </h2>
            <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
              {properties.length === 0 ? (
                <p className="p-8 text-center text-xs text-[#64748B]">
                  No saved properties yet. Dictate a listing or agreement above.
                </p>
              ) : (
                properties.map((p) => (
                  <div key={p.id} className="p-4 flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => setDraft(p)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-sm font-medium text-[#111827] dark:text-[#F0F3F6] truncate">
                        {p.title}
                      </p>
                      <p className="text-xs text-[#64748B] truncate mt-0.5 capitalize">
                        {p.recordKind.replace('_', ' ')} · {p.dealType} · {p.location || 'Unspecified'}
                      </p>
                    </button>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-xs font-semibold text-[#0F766E] dark:text-[#5EEAD4]">
                        {p.currency} {p.price.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDeleteProperty(p.id)}
                        aria-label={`Delete ${p.title}`}
                        className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      ) : (
        <section className="space-y-5">
          <form
            onSubmit={(e) => void handleAddLead(e)}
            className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-4 grid sm:grid-cols-12 gap-2.5"
          >
            <input
              type="text"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              placeholder="Client Name"
              className="sm:col-span-3 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
            />
            <select
              value={leadDeal}
              onChange={(e) => setLeadDeal(e.target.value as 'sale' | 'rent')}
              className="sm:col-span-2 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-xs"
            >
              <option value="rent">Wants Rent</option>
              <option value="sale">Wants Buy</option>
            </select>
            <input
              type="text"
              value={leadLocation}
              onChange={(e) => setLeadLocation(e.target.value)}
              placeholder="Preferred Area"
              className="sm:col-span-3 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
            />
            <input
              type="number"
              min="0"
              value={leadBudget}
              onChange={(e) => setLeadBudget(e.target.value)}
              placeholder="Max Budget"
              className="sm:col-span-2 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-sm font-mono"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Lead</span>
            </button>
          </form>

          {matchedPairs.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#64748B] rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22]">
              No client requirements yet. Speak or add a buyer/tenant lead to see automatic property matches.
            </p>
          ) : (
            <div className="space-y-4">
              {matchedPairs.map(({ lead, matches }) => (
                <div
                  key={lead.id}
                  className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
                        {lead.clientName} ·{' '}
                        <span className="text-[#0F766E] capitalize">Wants {lead.dealType}</span>
                      </p>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        {lead.preferredLocation || 'Any location'} · Max{' '}
                        {lead.maxBudget > 0 ? `${lead.currency} ${lead.maxBudget.toLocaleString()}` : 'Flexible'}
                        {lead.clientPhone ? ` · ${lead.clientPhone}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteLead(lead.id)}
                      aria-label={`Remove ${lead.clientName}`}
                      className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {matches.length === 0 ? (
                    <p className="text-xs text-[#64748B] italic">
                      No matching saved listings right now.
                    </p>
                  ) : (
                    <div className="space-y-2 pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
                      <p className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4]">
                        {matches.length} Matching Property Listing(s)
                      </p>
                      {matches.map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F7F8FA] dark:bg-[#0D1117] rounded-lg px-3 py-2"
                        >
                          <span className="font-medium text-[#111827] dark:text-[#F0F3F6]">
                            {m.title} — {m.location} ({m.currency} {m.price.toLocaleString()})
                          </span>
                          <OutputActionBar
                            compact
                            showPdfButton={false}
                            whatsappPhone={lead.clientPhone}
                            shareText={formatPropertyCardText(m, settings)}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
