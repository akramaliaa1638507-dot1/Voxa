import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Trash2, Upload, Volume2, X } from 'lucide-react';
import {
  AUTO_MALE_VOICE_VALUE,
  getAvailableSpeechVoices,
  isLikelyMaleVoice,
  previewTtsVoice,
  resolveBestMaleVoice,
} from '../lib/browserSpeech.ts';
import { GLOBAL_LANGUAGES, TRANSLATION_TARGET_LANGUAGES } from '../lib/languages.ts';
import { hashVoicePasscode } from '../lib/passcode.ts';
import { storageService } from '../storage/storageService.ts';
import type { UserSettings } from '../types.ts';

interface SettingsModalProps {
  open: boolean;
  focusFiles?: boolean;
  settings: UserSettings;
  onClose: () => void;
  onSaved: (next: UserSettings) => Promise<void>;
  onDataImported: () => Promise<void>;
  onInstallMacroDroidRules?: (webhookUrl: string) => Promise<number>;
}

export function SettingsModal({
  open,
  focusFiles = false,
  settings,
  onClose,
  onSaved,
  onDataImported,
  onInstallMacroDroidRules,
}: SettingsModalProps) {
  const [form, setForm] = useState(settings);
  const [newPasscode, setNewPasscode] = useState('');
  const [saving, setSaving] = useState(false);
  const [installingRules, setInstallingRules] = useState(false);
  const [busyBackup, setBusyBackup] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [highlightFiles, setHighlightFiles] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setForm(settings);
    setNewPasscode('');
    setNotice(null);
    setConfirmClear(false);
  }, [settings, open]);

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = () => {
      setAvailableVoices(getAvailableSpeechVoices());
    };
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !focusFiles) {
      setHighlightFiles(false);
      return;
    }
    setHighlightFiles(true);
    const scrollTimer = window.setTimeout(() => {
      backupSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    const fadeTimer = window.setTimeout(() => setHighlightFiles(false), 2400);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(fadeTimer);
    };
  }, [open, focusFiles]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      let nextForm = { ...form };
      if (newPasscode.trim()) {
        nextForm.voicePasscodeHash = await hashVoicePasscode(newPasscode.trim());
      }
      await onSaved(nextForm);
      setNewPasscode('');
      onClose();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleInstallMacroDroid = async () => {
    const cleanUrl = (form.macrodroidWebhookUrl || '').trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      setNotice({ type: 'err', text: 'Enter a valid http:// or https:// MacroDroid webhook URL first.' });
      return;
    }
    if (!onInstallMacroDroidRules) return;
    setInstallingRules(true);
    setNotice(null);
    try {
      const count = await onInstallMacroDroidRules(cleanUrl);
      setNotice({
        type: 'ok',
        text: `Added ${count} MacroDroid starter trigger(s) to Mobile & Web Assistant.`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not add rules.' });
    } finally {
      setInstallingRules(false);
    }
  };

  const handleExportBackup = async () => {
    setBusyBackup(true);
    setNotice(null);
    try {
      const backup = await storageService.exportBackup(form);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `voxaos-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setNotice({ type: 'ok', text: 'Backup exported as JSON.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setBusyBackup(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyBackup(true);
    setNotice(null);
    try {
      const raw = await file.text();
      const { importedRecords } = await storageService.importBackup(raw, importMode);
      await onDataImported();
      setNotice({
        type: 'ok',
        text: `Imported ${importedRecords} record(s) (${importMode} mode).`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Import failed.' });
    } finally {
      setBusyBackup(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClearAll = async () => {
    setBusyBackup(true);
    try {
      await storageService.clearAll();
      await onDataImported();
      setConfirmClear(false);
      setNotice({ type: 'ok', text: 'Local workspace data cleared.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Reset failed.' });
    } finally {
      setBusyBackup(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECEFF3] dark:border-[#202731]">
          <h2 id="settings-title" className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6]">
            Settings, Language &amp; Backup
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F3F6] dark:hover:bg-[#242C37] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Universal Language & Voice */}
          <div className="grid sm:grid-cols-3 gap-4">
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                Default Input Language
              </span>
              <select
                value={form.defaultLanguage}
                onChange={(e) => setForm((p) => ({ ...p, defaultLanguage: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs text-[#111827] dark:text-[#F0F3F6]"
              >
                {GLOBAL_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                Default Translate Target
              </span>
              <select
                value={form.targetTranslateLanguage}
                onChange={(e) => setForm((p) => ({ ...p, targetTranslateLanguage: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs text-[#111827] dark:text-[#F0F3F6]"
              >
                {TRANSLATION_TARGET_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                Assistant Voice (TTS)
              </span>
              <select
                value={form.preferredVoice}
                onChange={(e) => setForm((p) => ({ ...p, preferredVoice: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs text-[#111827] dark:text-[#F0F3F6]"
              >
                <option value="Charon">Charon (Deep &amp; Calm Male)</option>
                <option value="Fenrir">Fenrir (Steady Male)</option>
                <option value="Puck">Puck (Bright)</option>
                <option value="Kore">Kore (Warm &amp; Clear)</option>
                <option value="Zephyr">Zephyr (Soft)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <label className="flex-1 space-y-1 block min-w-0">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                Hands-Free Confirmation Voice (Rate 0.98 • Pitch 0.95)
              </span>
              <select
                value={form.preferredTtsVoice || AUTO_MALE_VOICE_VALUE}
                onChange={(e) =>
                  setForm((p) => ({ ...p, preferredTtsVoice: e.target.value }))
                }
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs text-[#111827] dark:text-[#F0F3F6]"
              >
                {(() => {
                  const autoPicked = resolveBestMaleVoice(availableVoices);
                  return (
                    <option value={AUTO_MALE_VOICE_VALUE}>
                      {autoPicked
                        ? `Auto-Lock Male (${autoPicked.name})`
                        : 'Auto-Lock Male Voice (Recommended)'}
                    </option>
                  );
                })()}
                {availableVoices.map((v) => {
                  const key = v.voiceURI || v.name;
                  const maleTag = isLikelyMaleVoice(v) ? ' • Male' : '';
                  return (
                    <option key={key} value={key}>
                      {`${v.name} (${v.lang}${maleTag})`}
                    </option>
                  );
                })}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                const ok = previewTtsVoice(
                  form.preferredTtsVoice || AUTO_MALE_VOICE_VALUE,
                  'Hello, I am VoxaOS. Main aap ki madad ke liye tayyar hoon.',
                );
                if (!ok) {
                  setNotice({
                    type: 'err',
                    text: 'Speech playback is unavailable in this browser.',
                  });
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] text-[#111827] dark:text-[#F0F3F6] hover:border-[#0F766E] cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#0F766E] dark:text-[#5EEAD4]" />
              <span>Preview Voice</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 items-end">
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                Default Currency
              </span>
              <select
                value={form.defaultCurrency || 'PKR'}
                onChange={(e) => setForm((p) => ({ ...p, defaultCurrency: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs text-[#111827] dark:text-[#F0F3F6]"
              >
                {['PKR', 'INR', 'USD', 'AED', 'SAR', 'GBP', 'EUR'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                Monthly Budget Target
              </span>
              <input
                type="number"
                min="0"
                value={form.monthlyBudget ?? 0}
                onChange={(e) => setForm((p) => ({ ...p, monthlyBudget: Number(e.target.value) }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs font-mono"
              />
            </label>
            <label className="flex items-center gap-2.5 pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.handsFreeMode)}
                onChange={(e) => setForm((p) => ({ ...p, handsFreeMode: e.target.checked }))}
                className="rounded accent-[#0F766E] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#111827] dark:text-[#F0F3F6]">
                Hands-Free Auto-Save &amp; Speak
              </span>
            </label>
          </div>

          {/* Wake-Word & Secret Voice Passcode */}
          <div className="pt-4 border-t border-[#ECEFF3] dark:border-[#202731] space-y-3">
            <div>
              <p className="text-xs font-semibold text-[#111827] dark:text-[#F0F3F6]">
                Wake-Word &amp; Secret Voice Passcode
              </p>
              <p className="text-xs text-[#64748B] dark:text-[#8B97A6] mt-0.5">
                Stored locally as a SHA-256 hash — never saved in plain text or command history.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 items-end">
              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">Wake Phrase</span>
                <input
                  type="text"
                  value={form.wakePhrase ?? 'Hey VoxaOS'}
                  onChange={(e) => setForm((p) => ({ ...p, wakePhrase: e.target.value }))}
                  placeholder="Hey VoxaOS"
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>
              <label className="flex items-center gap-2.5 pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.requireWakePhrase !== false}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, requireWakePhrase: e.target.checked }))
                  }
                  className="rounded accent-[#0F766E] w-4 h-4"
                />
                <span className="text-xs font-medium text-[#111827] dark:text-[#F0F3F6]">
                  Require wake phrase in Hands-Free mode
                </span>
              </label>
              <label className="space-y-1 block sm:col-span-2">
                <span className="text-xs text-[#64748B]">
                  {form.voicePasscodeHash
                    ? 'Change Secret Voice Passcode (currently enabled)'
                    : 'Set Optional Secret Voice Passcode (e.g. 4219 or "open sesame")'}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={newPasscode}
                    onChange={(e) => setNewPasscode(e.target.value)}
                    placeholder={
                      form.voicePasscodeHash
                        ? 'Enter new spoken PIN to replace...'
                        : 'Leave blank for no voice lock'
                    }
                    className="flex-1 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                  />
                  {form.voicePasscodeHash && (
                    <button
                      type="button"
                      onClick={() => {
                        setForm((p) => ({ ...p, voicePasscodeHash: '' }));
                        setNewPasscode('');
                      }}
                      className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] text-[#64748B] hover:text-[#B91C1C] cursor-pointer whitespace-nowrap"
                    >
                      Remove PIN
                    </button>
                  )}
                </div>
              </label>
            </div>
          </div>

          {/* Advanced Mobile Control (MacroDroid) */}
          <div className="pt-4 border-t border-[#ECEFF3] dark:border-[#202731] space-y-3">
            <div>
              <p className="text-xs font-semibold text-[#111827] dark:text-[#F0F3F6]">
                Universal Dynamic Mobile Control (MacroDroid Bridge)
              </p>
              <p className="text-xs text-[#64748B] dark:text-[#8B97A6] mt-0.5">
                Configure <strong>one single MacroDroid webhook</strong> to dynamically open any app, play media, type text, toggle Wi-Fi, or click any button without creating separate macros.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={form.macrodroidWebhookUrl || ''}
                onChange={(e) =>
                  setForm((p) => ({ ...p, macrodroidWebhookUrl: e.target.value }))
                }
                placeholder="https://trigger.macrodroid.com/YOUR-ID/voxaos"
                className="flex-1 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs font-mono"
              />
              {onInstallMacroDroidRules && (
                <button
                  type="button"
                  disabled={installingRules}
                  onClick={() => void handleInstallMacroDroid()}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-[#0F766E] text-[#0F766E] dark:text-[#5EEAD4] hover:bg-[#F0FDFA] dark:hover:bg-[#0D2624] cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {installingRules ? 'Adding...' : 'Add Starter Rules'}
                </button>
              )}
            </div>

            <div className="bg-[#F7F8FA] dark:bg-[#0D1117] border border-[#E2E6EC] dark:border-[#242C37] rounded-lg p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-[#111827] dark:text-[#F0F3F6]">
                  Clean Webhook URL Format Sent Automatically
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const base = (form.macrodroidWebhookUrl || 'https://trigger.macrodroid.com/YOUR-ID/voxaos').trim().replace(/[?&]+$/, '');
                    const sample = `${base}?https://www.youtube.com/results?search_query=naat`;
                    void navigator.clipboard?.writeText(sample);
                    setNotice({ type: 'ok', text: 'Copied sample MacroDroid webhook URL.' });
                  }}
                  className="text-[11px] font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
                >
                  Copy Sample URL
                </button>
              </div>
              <p className="text-[11px] font-mono text-[#0F766E] dark:text-[#5EEAD4] break-all bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#242C37] rounded px-2.5 py-1.5">
                {'<webhookUrl>?https://...'}
              </p>
              <p className="text-[11px] text-[#526071] dark:text-[#9CA8B8]">
                For websites, searches, YouTube, WhatsApp, Facebook, and app deep-links, VoxaOS sends only the direct target URL after <code className="font-mono">?</code> so MacroDroid&apos;s <code className="font-mono">{'{webhook_query_params}'}</code> opens immediately. Non-URL device actions (like Wi-Fi toggle) still pass structured <code className="font-mono">action</code>/<code className="font-mono">query</code> parameters.
              </p>
              <ol className="text-xs text-[#526071] dark:text-[#9CA8B8] space-y-1 list-decimal list-inside pt-2 border-t border-[#E2E6EC] dark:border-[#242C37]">
                <li>Create <strong>one Macro</strong> in MacroDroid with Trigger: <strong>Webhook (URL)</strong>, then paste your URL above.</li>
                <li>Add Action: <strong>Open Website</strong> and set the URL field to <code className="font-mono">{'{webhook_query_params}'}</code>.</li>
                <li>Any web search, YouTube video, WhatsApp, Facebook, or app deep-link sent from VoxaOS will launch directly on your Android phone.</li>
              </ol>
            </div>
          </div>

          <div className="pt-4 border-t border-[#ECEFF3] dark:border-[#202731] space-y-3">
            <p className="text-xs font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Shopkeeper POS &amp; Real Estate Profile
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={form.shopName || ''}
                onChange={(e) => setForm((p) => ({ ...p, shopName: e.target.value }))}
                placeholder="Shop / Store Name"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={form.shopPhone || ''}
                onChange={(e) => setForm((p) => ({ ...p, shopPhone: e.target.value }))}
                placeholder="Shop WhatsApp / Phone"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
              />
              <input
                type="text"
                value={form.shopAddress || ''}
                onChange={(e) => setForm((p) => ({ ...p, shopAddress: e.target.value }))}
                placeholder="Shop Address"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm sm:col-span-2"
              />
              <input
                type="text"
                value={form.agencyName || ''}
                onChange={(e) => setForm((p) => ({ ...p, agencyName: e.target.value }))}
                placeholder="Real Estate Agency Name"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={form.agencyPhone || ''}
                onChange={(e) => setForm((p) => ({ ...p, agencyPhone: e.target.value }))}
                placeholder="Agency Phone / WhatsApp"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          {/* Storage Adapter & JSON Backup */}
          <div
            ref={backupSectionRef}
            className={`pt-4 border-t border-[#ECEFF3] dark:border-[#202731] space-y-4 rounded-lg transition-colors ${
              highlightFiles ? 'bg-[#F0FDFA] dark:bg-[#0D2624]/60 p-3 -mx-3' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#111827] dark:text-[#F0F3F6]">
                  Storage &amp; JSON Backup
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#8B97A6] mt-0.5">
                  Active adapter: Browser LocalStorage (swappable to Supabase, Firebase, or PostgreSQL via one config key)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busyBackup}
                onClick={() => void handleExportBackup()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] text-[#111827] dark:text-[#F0F3F6] hover:border-[#0F766E] cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON Backup</span>
              </button>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Import merge strategy"
                  value={importMode}
                  onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
                  className="px-2.5 py-2 text-xs rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117]"
                >
                  <option value="merge">Merge</option>
                  <option value="replace">Replace</option>
                </select>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busyBackup}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] text-[#111827] dark:text-[#F0F3F6] hover:border-[#0F766E] cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import JSON</span>
                </button>
              </div>

              {confirmClear ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyBackup}
                    onClick={() => void handleClearAll()}
                    className="px-3 py-2 text-xs font-medium rounded-lg bg-[#B91C1C] text-white cursor-pointer"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-2 text-xs text-[#64748B] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#64748B] hover:text-[#B91C1C] cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Data</span>
                </button>
              )}
            </div>
          </div>

          {/* Clinic Letterhead */}
          <div className="pt-4 border-t border-[#ECEFF3] dark:border-[#202731] space-y-4">
            <p className="text-xs font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Doctor Mode Letterhead
            </p>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">Clinic Name</span>
                <input
                  type="text"
                  value={form.clinicName}
                  onChange={(e) => setForm((p) => ({ ...p, clinicName: e.target.value }))}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">Doctor Name</span>
                <input
                  type="text"
                  value={form.doctorName}
                  onChange={(e) => setForm((p) => ({ ...p, doctorName: e.target.value }))}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">Credentials</span>
                <input
                  type="text"
                  value={form.doctorCredentials}
                  onChange={(e) => setForm((p) => ({ ...p, doctorCredentials: e.target.value }))}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">License / Registration No.</span>
                <input
                  type="text"
                  value={form.licenseNumber}
                  onChange={(e) => setForm((p) => ({ ...p, licenseNumber: e.target.value }))}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">Clinic Phone</span>
                <input
                  type="text"
                  value={form.clinicPhone}
                  onChange={(e) => setForm((p) => ({ ...p, clinicPhone: e.target.value }))}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">Clinic Address</span>
                <input
                  type="text"
                  value={form.clinicAddress}
                  onChange={(e) => setForm((p) => ({ ...p, clinicAddress: e.target.value }))}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-[#ECEFF3] dark:border-[#202731] space-y-2">
            <label className="space-y-1 block">
              <span className="text-xs font-semibold text-[#111827] dark:text-[#F0F3F6]">
                Office Mode Email Signature
              </span>
              <textarea
                rows={3}
                value={form.officeSignature}
                onChange={(e) => setForm((p) => ({ ...p, officeSignature: e.target.value }))}
                placeholder={'Best regards,\nYour Name'}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm resize-none"
              />
            </label>
          </div>

          {notice && (
            <p
              className={`text-xs ${
                notice.type === 'ok' ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-[#B91C1C]'
              }`}
              role="status"
            >
              {notice.text}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Settings</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
