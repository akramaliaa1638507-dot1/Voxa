import { useEffect, useMemo, useState } from 'react';
import {
  FilePlus2,
  Languages,
  Loader2,
  Printer,
  Save,
  Search,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VoiceComposer } from './VoiceComposer.tsx';
import { OutputActionBar } from './OutputActionBar.tsx';
import { ModuleIcon } from './ModuleIcon.tsx';
import { aiExtractModuleRecord, aiTranslate } from '../lib/aiClient.ts';
import { speakTextWithGemini, stopActiveAudio } from '../lib/audio.ts';
import {
  TRANSLATION_TARGET_LANGUAGES,
  detectTextDirection,
  getLanguageLabel,
  getScriptFontClass,
} from '../lib/languages.ts';
import { formatGenericRecordText } from '../lib/shareUtils.ts';
import type { VoxaModule } from '../modules/types.ts';
import type { GenericModuleRecord, LanguageOption, UserSettings } from '../types.ts';

interface GenericModuleViewProps {
  module: VoxaModule;
  records: GenericModuleRecord[];
  settings: UserSettings;
  language: LanguageOption;
  selectedId?: string | null;
  onLanguageChange: (lang: LanguageOption) => void;
  onSaveRecord: (
    payload: Omit<GenericModuleRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<GenericModuleRecord>;
  onDeleteRecord: (id: string) => Promise<void>;
}

function emptyFields(mod: VoxaModule): Record<string, string> {
  const obj: Record<string, string> = {};
  for (const f of mod.fields) {
    obj[f.key] = f.type === 'select' && f.options?.[0] ? f.options[0] : '';
  }
  return obj;
}

export function GenericModuleView({
  module,
  records,
  settings,
  language,
  selectedId,
  onLanguageChange,
  onSaveRecord,
  onDeleteRecord,
}: GenericModuleViewProps) {
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [fields, setFields] = useState<Record<string, string>>(() => emptyFields(module));
  const [recordLanguage, setRecordLanguage] = useState('en');
  const [rawDictation, setRawDictation] = useState('');
  const [translateTarget, setTranslateTarget] = useState(settings.targetTranslateLanguage || 'ur');
  const [searchQuery, setSearchQuery] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const moduleRecords = useMemo(
    () => records.filter((r) => r.moduleId === module.id),
    [records, module.id],
  );

  useEffect(() => {
    setEditingId(undefined);
    setTitle('');
    setFields(emptyFields(module));
    setRawDictation('');
    setFeedback(null);
  }, [module.id]);

  useEffect(() => {
    if (!selectedId) return;
    const found = moduleRecords.find((r) => r.id === selectedId);
    if (found) loadRecord(found);
  }, [selectedId, moduleRecords]);

  const loadRecord = (rec: GenericModuleRecord) => {
    setEditingId(rec.id);
    setTitle(rec.title);
    setFields({ ...emptyFields(module), ...rec.fields });
    setRecordLanguage(rec.language || 'en');
    setRawDictation(rec.rawDictation || '');
    setFeedback(null);
  };

  const resetForm = () => {
    setEditingId(undefined);
    setTitle('');
    setFields(emptyFields(module));
    setRecordLanguage('en');
    setRawDictation('');
    setFeedback(null);
  };

  const handleVoiceExtract = async (input: string) => {
    setIsExtracting(true);
    setFeedback(null);
    try {
      const extracted = await aiExtractModuleRecord({
        moduleName: module.name,
        systemPromptTemplate: module.systemPromptTemplate,
        fields: module.fields.map((f) => ({
          key: f.key,
          label: f.label,
          type: f.type,
          description: f.description,
        })),
        input,
        languageHint: language,
      });

      setEditingId(undefined);
      setTitle(extracted.title || input.slice(0, 60));
      setFields({ ...emptyFields(module), ...(extracted.fields ?? {}) });
      setRecordLanguage(extracted.detectedLanguage || 'en');
      setRawDictation(input);
      setFeedback({
        type: 'ok',
        text: `${extracted.assistantReply} (${extracted.detectedLanguageName})`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Extraction failed.' });
      throw err;
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a record title before saving.' });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      const saved = await onSaveRecord({
        id: editingId,
        moduleId: module.id,
        title: title.trim(),
        fields,
        language: recordLanguage,
        rawDictation,
      });
      setEditingId(saved.id);
      setFeedback({ type: 'ok', text: `Saved "${saved.title}" to ${module.name}.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTranslate = async () => {
    if (!title.trim() && Object.values(fields).every((v) => !v.trim())) {
      setFeedback({ type: 'err', text: 'Fill or dictate a record first to translate it.' });
      return;
    }
    setIsTranslating(true);
    setFeedback(null);
    try {
      const targetName = getLanguageLabel(translateTarget);
      const res = await aiTranslate({
        targetLanguage: targetName,
        fields: { __title: title, ...fields },
      });
      if (res.translatedFields) {
        const nextTitle = res.translatedFields.__title ?? title;
        const nextFields: Record<string, string> = { ...fields };
        for (const key of Object.keys(fields)) {
          if (typeof res.translatedFields[key] === 'string') {
            nextFields[key] = res.translatedFields[key];
          }
        }
        setTitle(nextTitle);
        setFields(nextFields);
        setRecordLanguage(translateTarget);
      }
      setFeedback({ type: 'ok', text: `Translated record to ${targetName}.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Translation failed.' });
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSpeak = async () => {
    if (isSpeaking) {
      stopActiveAudio();
      setIsSpeaking(false);
      return;
    }
    const content = [title, ...Object.values(fields)].filter(Boolean).join('. ');
    if (!content.trim()) return;
    setIsSpeaking(true);
    try {
      await speakTextWithGemini(content, recordLanguage, settings.preferredVoice);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Playback failed.' });
    } finally {
      setIsSpeaking(false);
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return moduleRecords;
    return moduleRecords.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        Object.values(r.fields).some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [moduleRecords, searchQuery]);

  const titleDir = detectTextDirection(title, recordLanguage);
  const titleFont = getScriptFontClass(title, recordLanguage);

  return (
    <div className="space-y-8">
      <section className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 text-[#0F766E] dark:text-[#5EEAD4]">
              <ModuleIcon iconKey={module.iconKey} className="w-5 h-5" />
              <span className="text-xs font-medium capitalize">{module.category} module</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
              {module.name}
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#8B97A6] max-w-2xl">
              {module.description}
            </p>
          </div>
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] text-[#111827] dark:text-[#F0F3F6] hover:bg-[#F1F3F6] dark:hover:bg-[#1E2530] whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>New Record</span>
          </button>
        </div>

        <VoiceComposer
          compact
          placeholder={`Speak or type in any language to populate ${module.name}...`}
          submitLabel="Generate"
          language={language}
          onLanguageChange={onLanguageChange}
          onSubmit={handleVoiceExtract}
          isBusy={isExtracting}
          examples={module.examplePrompts}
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
      </section>

      {/* Dynamic Schema Form + Printable Card */}
      <section className="grid xl:grid-cols-12 gap-8 items-start">
        <div className="no-print xl:col-span-7 rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECEFF3] dark:border-[#202731]">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Structured Record Editor
            </h2>
            <span className="text-xs text-[#64748B] dark:text-[#8B97A6]">
              Language: {getLanguageLabel(recordLanguage)}
            </span>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Title</span>
            <input
              type="text"
              dir={titleDir}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`Enter ${module.name} title`}
              className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm text-[#111827] dark:text-[#F0F3F6] ${titleFont}`}
            />
          </label>

          <div className="grid sm:grid-cols-2 gap-4">
            {module.fields.map((field) => {
              const val = fields[field.key] ?? '';
              const dir = detectTextDirection(val, recordLanguage);
              const font = getScriptFontClass(val, recordLanguage);
              const isWide = field.type === 'textarea';
              return (
                <label key={field.key} className={`space-y-1.5 block ${isWide ? 'sm:col-span-2' : ''}`}>
                  <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                    {field.label}
                  </span>
                  {field.type === 'textarea' ? (
                    <textarea
                      rows={3}
                      dir={dir}
                      value={val}
                      onChange={(e) => setFields((p) => ({ ...p, [field.key]: e.target.value }))}
                      placeholder={field.placeholder || ''}
                      className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm text-[#111827] dark:text-[#F0F3F6] resize-y ${font}`}
                    />
                  ) : field.type === 'select' ? (
                    <select
                      value={val}
                      onChange={(e) => setFields((p) => ({ ...p, [field.key]: e.target.value }))}
                      className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm text-[#111827] dark:text-[#F0F3F6]"
                    >
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'}
                      dir={field.type === 'date' || field.type === 'number' ? 'ltr' : dir}
                      value={val}
                      onChange={(e) => setFields((p) => ({ ...p, [field.key]: e.target.value }))}
                      placeholder={field.placeholder || ''}
                      className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm text-[#111827] dark:text-[#F0F3F6] ${
                        field.type === 'date' || field.type === 'number' ? 'font-mono tabular-nums' : font
                      }`}
                    />
                  )}
                </label>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#ECEFF3] dark:border-[#202731] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{editingId ? 'Update Record' : 'Save Record'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] text-[#111827] dark:text-[#F0F3F6] cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print PDF</span>
              </button>
              <button
                type="button"
                onClick={handleSpeak}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#526071] dark:text-[#8B97A6] hover:text-[#0F766E] cursor-pointer whitespace-nowrap"
              >
                {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{isSpeaking ? 'Stop' : 'Speak'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Translate record target language"
                value={translateTarget}
                onChange={(e) => setTranslateTarget(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] text-[#111827] dark:text-[#F0F3F6]"
              >
                {TRANSLATION_TARGET_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={isTranslating}
                onClick={() => void handleTranslate()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#0F766E] text-[#0F766E] dark:text-[#5EEAD4] hover:bg-[#F0FDFA] dark:hover:bg-[#0D2624] cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {isTranslating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Languages className="w-3.5 h-3.5" />
                )}
                <span>Translate</span>
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
            <OutputActionBar
              compact
              printLabel="Print"
              pdfLabel="Download PDF"
              shareText={formatGenericRecordText(
                module.name,
                title,
                fields,
                Object.fromEntries(module.fields.map((f) => [f.key, f.label])),
              )}
            />
          </div>
        </div>

        {/* Printable Document Preview */}
        <div className="xl:col-span-5">
          <div className="print-only-root rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white text-[#111827] p-7 space-y-5 shadow-xs">
            <div className="border-b-2 border-[#0F766E] pb-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#0F766E] uppercase tracking-wide">
                  VoxaOS · {module.name}
                </p>
                <h3
                  dir={titleDir}
                  className={`text-lg font-bold text-[#111827] mt-1 ${titleFont}`}
                >
                  {title || 'Untitled Document'}
                </h3>
              </div>
              <span className="text-xs text-[#64748B] tabular-nums shrink-0">
                {new Date().toLocaleDateString()}
              </span>
            </div>

            <div className="space-y-4">
              {module.fields.map((f) => {
                const v = fields[f.key];
                if (!v) return null;
                const d = detectTextDirection(v, recordLanguage);
                const font = getScriptFontClass(v, recordLanguage);
                return (
                  <div key={f.key} className="space-y-1">
                    <p className="text-[11px] font-semibold text-[#64748B]">{f.label}</p>
                    <p
                      dir={d}
                      className={`text-sm whitespace-pre-wrap text-[#111827] ${font}`}
                    >
                      {v}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Saved Records */}
      <section className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6]">
            Saved {module.name} Records ({moduleRecords.length})
          </h2>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search records"
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] w-52"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B] dark:text-[#8B97A6]">
              No saved records yet. Speak or type above to create your first {module.name} entry.
            </div>
          ) : (
            filtered.map((rec) => {
              const dir = detectTextDirection(rec.title, rec.language);
              const font = getScriptFontClass(rec.title, rec.language);
              return (
                <div
                  key={rec.id}
                  className="p-4 flex items-center justify-between gap-4 hover:bg-[#F9FAFB] dark:hover:bg-[#1B222C]"
                >
                  <button
                    type="button"
                    onClick={() => loadRecord(rec)}
                    className="min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <p
                      dir={dir}
                      className={`text-sm font-medium truncate text-[#111827] dark:text-[#F0F3F6] ${font}`}
                    >
                      {rec.title}
                    </p>
                    <p className="text-xs text-[#64748B] dark:text-[#8B97A6] tabular-nums">
                      {getLanguageLabel(rec.language)} · {new Date(rec.updatedAt).toLocaleDateString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteRecord(rec.id)}
                    aria-label={`Delete ${rec.title}`}
                    className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
