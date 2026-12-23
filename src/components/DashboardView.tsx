import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  FileText,
  Languages,
  Loader2,
  Mail,
  Search,
  SquareCheck,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VoiceComposer } from './VoiceComposer.tsx';
import { ModuleIcon } from './ModuleIcon.tsx';
import { aiTranslate } from '../lib/aiClient.ts';
import { speakTextWithGemini, stopActiveAudio } from '../lib/audio.ts';
import {
  TRANSLATION_TARGET_LANGUAGES,
  detectTextDirection,
  getLanguageLabel,
  getScriptFontClass,
} from '../lib/languages.ts';
import type { VoxaModule } from '../modules/types.ts';
import {
  formatRelativeTime,
  type ActionLogRecord,
  type AppSection,
  type AssistantLaunchAction,
  type DashboardSummary,
  type LanguageOption,
  type OfficeTab,
  type VoiceCommandRecord,
} from '../types.ts';

interface DashboardViewProps {
  summary: DashboardSummary;
  recentActionLogs?: ActionLogRecord[];
  professionModules: VoxaModule[];
  handsFreeBar?: ReactNode;
  lastExecution?: {
    command: VoiceCommandRecord;
    linkedLabel?: string;
    launchAction?: AssistantLaunchAction;
  } | null;
  handsFreeMode: boolean;
  onToggleHandsFree: () => Promise<void>;
  language: LanguageOption;
  defaultTranslateTarget: string;
  preferredVoice: string;
  enabledModuleNames: string[];
  onLanguageChange: (lang: LanguageOption) => void;
  onRunCommand: (transcript: string) => Promise<{
    command: VoiceCommandRecord;
    linkedLabel?: string;
    launchAction?: AssistantLaunchAction;
  }>;
  onDeleteCommand: (id: string) => Promise<void>;
  onNavigate: (section: AppSection, options?: { officeTab?: OfficeTab; entityId?: string }) => void;
}

const VOICE_EXAMPLES = [
  {
    label: 'POS Bill (EN)',
    lang: 'en',
    text: '1 Olpers milk small pack 90 rupees, 2 bread 240 rupees. Paid 500 cash.',
  },
  {
    label: 'Rx (English)',
    lang: 'en',
    text: 'Patient Tariq Mahmood, 42 male, fever and cough for 3 days. Amoxicillin 500mg TDS for 5 days, Panadol 500mg SOS.',
  },
  {
    label: 'نسخہ (اردو)',
    lang: 'ur',
    text: 'مریضہ عائشہ بی بی، عمر 29 سال، سر درد اور ہلکا بخار دو دن سے۔ پیناڈول 500 ملی گرام صبح شام تین دن کے لیے۔',
  },
  {
    label: 'Expense (EN)',
    lang: 'en',
    text: 'Spent 1500 rupees on groceries today.',
  },
  {
    label: 'Property (EN)',
    lang: 'en',
    text: 'List a 5 marla brand new house for sale in Bahria Town Phase 8, 4 bedrooms, demand 2.4 crore PKR.',
  },
  {
    label: 'Google Search',
    lang: 'en',
    text: 'Search Google for today gold rate in Pakistan',
  },
];

export function DashboardView({
  summary,
  recentActionLogs = [],
  professionModules,
  handsFreeBar,
  lastExecution = null,
  handsFreeMode,
  onToggleHandsFree,
  language,
  defaultTranslateTarget,
  preferredVoice,
  enabledModuleNames,
  onLanguageChange,
  onRunCommand,
  onDeleteCommand,
  onNavigate,
}: DashboardViewProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastCommand, setLastCommand] = useState<{
    command: VoiceCommandRecord;
    linkedLabel?: string;
    launchAction?: AssistantLaunchAction;
  } | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [translateTarget, setTranslateTarget] = useState(defaultTranslateTarget || 'ur');
  const [translating, setTranslating] = useState(false);
  const [translatedReply, setTranslatedReply] = useState<{ text: string; lang: string } | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);

  const activeExecution = lastExecution ?? lastCommand;

  const handleCommand = async (transcript: string) => {
    setIsProcessing(true);
    setError(null);
    setTranslatedReply(null);
    try {
      const outcome = await onRunCommand(transcript);
      setLastCommand(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process voice command.');
      throw err;
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTranslateReply = async () => {
    if (!activeExecution?.command.assistantReply) return;
    setTranslating(true);
    setError(null);
    try {
      const label = getLanguageLabel(translateTarget);
      const res = await aiTranslate({
        targetLanguage: label,
        text: activeExecution.command.assistantReply,
      });
      if (res.translatedText) {
        setTranslatedReply({ text: res.translatedText, lang: translateTarget });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslating(false);
    }
  };

  const handleSpeak = async (cmd: VoiceCommandRecord, overrideText?: string, overrideLang?: string) => {
    if (speakingId === cmd.id) {
      stopActiveAudio();
      setSpeakingId(null);
      return;
    }
    setError(null);
    setSpeakingId(cmd.id);
    try {
      await speakTextWithGemini(
        overrideText ?? cmd.assistantReply,
        overrideLang ?? cmd.detectedLanguage,
        preferredVoice,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice playback failed.');
    } finally {
      setSpeakingId(null);
    }
  };

  const openLinkedItem = (cmd: VoiceCommandRecord) => {
    if (cmd.linkedEntityType === 'prescription' && cmd.linkedEntityId) {
      onNavigate('doctor', { entityId: cmd.linkedEntityId });
    } else if (cmd.linkedEntityType === 'email_draft' && cmd.linkedEntityId) {
      onNavigate('office', { officeTab: 'emails', entityId: cmd.linkedEntityId });
    } else if (cmd.linkedEntityType === 'task' && cmd.linkedEntityId) {
      onNavigate('office', { officeTab: 'tasks', entityId: cmd.linkedEntityId });
    } else if (cmd.linkedEntityType === 'action_rule') {
      onNavigate('actions');
    } else if (cmd.linkedEntityType === 'pos_bill' && cmd.linkedEntityId) {
      onNavigate('shopkeeper', { entityId: cmd.linkedEntityId });
    } else if (cmd.linkedEntityType === 'finance_entry') {
      onNavigate('finance');
    } else if (cmd.linkedEntityType === 'property' && cmd.linkedEntityId) {
      onNavigate('realestate', { entityId: cmd.linkedEntityId });
    } else if (cmd.linkedEntityType === 'module_record' && cmd.linkedEntityId) {
      onNavigate(cmd.mode, { entityId: cmd.linkedEntityId });
    }
  };

  const availableModes = useMemo(() => {
    const set = new Set<string>(['all', 'doctor', 'office', 'actions', 'general']);
    summary.recentCommands.forEach((c) => set.add(c.mode));
    return Array.from(set);
  }, [summary.recentCommands]);

  const filteredCommands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.recentCommands.filter((cmd) => {
      if (modeFilter !== 'all' && cmd.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        cmd.transcript.toLowerCase().includes(q) ||
        cmd.assistantReply.toLowerCase().includes(q) ||
        cmd.mode.toLowerCase().includes(q) ||
        (cmd.detectedLanguageName || '').toLowerCase().includes(q)
      );
    });
  }, [summary.recentCommands, searchQuery, modeFilter]);

  return (
    <div className="space-y-8">
      {/* 1-Tap Profession & Daily Life Hub */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
              Profession &amp; Daily Life Hub
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#8B97A6] mt-0.5">
              Tap a role for zero-typing execution, or speak directly below in any language for automatic routing.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {!handsFreeBar && (
              <button
                type="button"
                onClick={() => void onToggleHandsFree()}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  handsFreeMode
                    ? 'border-[#0F766E] bg-[#F0FDFA] dark:bg-[#0D2624] text-[#0F766E] dark:text-[#5EEAD4]'
                    : 'border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] text-[#526071] dark:text-[#8B97A6]'
                }`}
              >
                Hands-Free: {handsFreeMode ? 'On' : 'Off'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('modules')}
              className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage Modules
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {professionModules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onNavigate(mod.id)}
              className="text-left rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] hover:border-[#0F766E] dark:hover:border-[#5EEAD4] p-4 transition-colors cursor-pointer space-y-2 group"
            >
              <div className="flex items-center justify-between text-[#0F766E] dark:text-[#5EEAD4]">
                <ModuleIcon iconKey={mod.iconKey} className="w-5 h-5" />
                <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6] leading-snug">
                  {mod.name}
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#8B97A6] line-clamp-1 mt-0.5 capitalize">
                  {mod.category}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Primary Universal Voice Stage */}
      <section className="space-y-4">
        {handsFreeBar}

        {activeExecution && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-[#99F6E4] dark:border-[#115E59] bg-[#F0FDFA] dark:bg-[#0D2624] p-5 space-y-4"
          >
            {activeExecution.launchAction?.url && (
              <a
                href={activeExecution.launchAction.url}
                target={
                  activeExecution.launchAction.kind === 'phone_call' ||
                  activeExecution.launchAction.kind === 'email'
                    ? undefined
                    : '_blank'
                }
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors cursor-pointer"
              >
                <span>{activeExecution.launchAction.label}</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" />
              </a>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] capitalize">
                Live Execution · {activeExecution.command.mode} mode ·{' '}
                {activeExecution.command.detectedLanguageName ||
                  getLanguageLabel(activeExecution.command.detectedLanguage)}
              </p>
              {activeExecution.launchAction?.webhookStatus && (
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold font-mono ${
                    activeExecution.launchAction.webhookDispatched
                      ? activeExecution.launchAction.webhookStatus === 'Failed' ||
                        /^[45]\d\d/.test(activeExecution.launchAction.webhookStatus)
                        ? 'bg-[#FEF2F2] dark:bg-[#2A1515] text-[#B91C1C] dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#7F1D1D]'
                        : 'bg-[#ECFDF5] dark:bg-[#062C22] text-[#047857] dark:text-[#6EE7B7] border border-[#A7F3D0] dark:border-[#065F46]'
                      : activeExecution.launchAction.webhookStatus === 'Failed'
                        ? 'bg-[#FEF2F2] dark:bg-[#2A1515] text-[#B91C1C] dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#7F1D1D]'
                        : 'bg-[#FFFBEB] dark:bg-[#2B210B] text-[#B45309] dark:text-[#FCD34D] border border-[#FDE68A] dark:border-[#78350F]'
                  }`}
                >
                  MacroDroid: {activeExecution.launchAction.webhookStatus}
                </span>
              )}
            </div>

            <div className="space-y-2">
              <div className="rounded-lg bg-white/80 dark:bg-[#161B22]/80 border border-[#CCFBF1] dark:border-[#134E4A] px-3.5 py-2.5 space-y-2">
                <div>
                  <p className="text-[11px] font-medium text-[#64748B] dark:text-[#8B97A6]">
                    Recognized Command
                  </p>
                  <p
                    dir={detectTextDirection(
                      activeExecution.command.transcript,
                      activeExecution.command.detectedLanguage,
                    )}
                    className={`text-sm font-medium text-[#111827] dark:text-[#F0F3F6] mt-0.5 ${getScriptFontClass(
                      activeExecution.command.transcript,
                      activeExecution.command.detectedLanguage,
                    )}`}
                  >
                    {activeExecution.command.transcript}
                  </p>
                </div>
                {(activeExecution.command.correctedCommand ||
                  activeExecution.launchAction?.correctedCommand) && (
                  <div className="pt-2 border-t border-[#CCFBF1] dark:border-[#134E4A]">
                    <p className="text-[11px] font-semibold text-[#0F766E] dark:text-[#5EEAD4]">
                      Corrected Command
                    </p>
                    <p
                      dir={detectTextDirection(
                        activeExecution.command.correctedCommand ||
                          activeExecution.launchAction?.correctedCommand ||
                          '',
                        activeExecution.command.detectedLanguage,
                      )}
                      className={`text-sm font-medium text-[#0F766E] dark:text-[#CCFBF1] mt-0.5 ${getScriptFontClass(
                        activeExecution.command.correctedCommand ||
                          activeExecution.launchAction?.correctedCommand ||
                          '',
                        activeExecution.command.detectedLanguage,
                      )}`}
                    >
                      {activeExecution.command.correctedCommand ||
                        activeExecution.launchAction?.correctedCommand}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] font-medium text-[#64748B] dark:text-[#8B97A6]">
                    Action Taken
                  </p>
                  <p
                    dir={detectTextDirection(
                      activeExecution.command.assistantReply,
                      activeExecution.command.detectedLanguage,
                    )}
                    className={`text-sm font-medium text-[#111827] dark:text-[#F0F3F6] ${getScriptFontClass(
                      activeExecution.command.assistantReply,
                      activeExecution.command.detectedLanguage,
                    )}`}
                  >
                    {activeExecution.command.assistantReply}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleSpeak(activeExecution.command)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#99F6E4] dark:border-[#115E59] bg-white dark:bg-[#161B22] text-[#0F766E] dark:text-[#5EEAD4] cursor-pointer whitespace-nowrap"
                  >
                    {speakingId === activeExecution.command.id ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>{speakingId === activeExecution.command.id ? 'Stop' : 'Speak'}</span>
                  </button>
                  {activeExecution.command.linkedEntityType && !activeExecution.launchAction?.url && (
                    <button
                      type="button"
                      onClick={() => openLinkedItem(activeExecution.command)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer whitespace-nowrap"
                    >
                      <span>{activeExecution.linkedLabel || 'Open Record'}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {activeExecution.launchAction?.dynamicParams && (
              <p className="text-[11px] font-mono text-[#526071] dark:text-[#9CA8B8] break-all">
                {activeExecution.launchAction.dynamicParams.targetUrl
                  ? `?${activeExecution.launchAction.dynamicParams.targetUrl}`
                  : `?action=${activeExecution.launchAction.dynamicParams.action}&app=${activeExecution.launchAction.dynamicParams.app}&query=${activeExecution.launchAction.dynamicParams.query}${
                      activeExecution.launchAction.dynamicParams.button
                        ? `&button=${activeExecution.launchAction.dynamicParams.button}`
                        : ''
                    }`}
              </p>
            )}

            <div className="pt-2 border-t border-[#CCFBF1]/80 dark:border-[#134E4A] flex flex-wrap items-center gap-2">
              <select
                aria-label="Translate reply target language"
                value={translateTarget}
                onChange={(e) => setTranslateTarget(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-md border border-[#99F6E4] dark:border-[#115E59] bg-white dark:bg-[#161B22]"
              >
                {TRANSLATION_TARGET_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={translating}
                onClick={() => void handleTranslateReply()}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
              >
                {translating ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Languages className="w-3.5 h-3.5" />
                )}
                <span>Translate Reply</span>
              </button>
            </div>

            {translatedReply && (
              <p
                dir={detectTextDirection(translatedReply.text, translatedReply.lang)}
                className={`text-sm text-[#111827] dark:text-[#F0F3F6] pt-1 ${getScriptFontClass(
                  translatedReply.text,
                  translatedReply.lang,
                )}`}
              >
                {translatedReply.text}
              </p>
            )}
          </div>
        )}

        <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">
          Auto-routing active across {enabledModuleNames.length} modules: {enabledModuleNames.join(', ')}
        </p>

        <VoiceComposer
          placeholder="Speak or type in English, اردو, العربية, हिन्दी, Español, Français, or any language..."
          submitLabel="Run Command"
          language={language}
          onLanguageChange={onLanguageChange}
          onSubmit={handleCommand}
          isBusy={isProcessing}
          examples={VOICE_EXAMPLES}
        />

        {error && (
          <div
            className="rounded-lg border border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2A1515] px-4 py-3 text-sm text-[#B91C1C] dark:text-[#FCA5A5]"
            role="alert"
          >
            {error}
          </div>
        )}
      </section>

      {/* Hairline Stats Row */}
      <section className="grid grid-cols-2 lg:grid-cols-5 border-y border-[#E2E6EC] dark:border-[#242C37] divide-y lg:divide-y-0 lg:divide-x divide-[#E2E6EC] dark:divide-[#242C37]">
        {[
          { label: 'Voice Commands', value: summary.stats.voiceCommands, onClick: () => setModeFilter('all') },
          { label: 'Prescriptions', value: summary.stats.prescriptions, onClick: () => onNavigate('doctor') },
          { label: 'Email Drafts', value: summary.stats.emailDrafts, onClick: () => onNavigate('office', { officeTab: 'emails' }) },
          { label: 'Open Tasks', value: summary.stats.openTasks, onClick: () => onNavigate('office', { officeTab: 'tasks' }) },
          { label: 'Active Actions', value: summary.stats.activeActions, onClick: () => onNavigate('actions') },
        ].map((metric) => (
          <button
            key={metric.label}
            type="button"
            onClick={metric.onClick}
            className="py-5 px-4 text-left hover:bg-white/70 dark:hover:bg-[#161B22]/70 transition-colors cursor-pointer"
          >
            <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">{metric.label}</p>
            <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#111827] dark:text-[#F0F3F6]">
              {metric.value}
            </p>
          </button>
        ))}
      </section>

      {/* Activity + Quick Jump Split */}
      <section className="grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Command History
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search commands"
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] w-44"
                />
              </div>

              <select
                aria-label="Filter command mode"
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] capitalize"
              >
                {availableModes.map((m) => (
                  <option key={m} value={m}>
                    {m === 'all' ? 'All modes' : m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
            {filteredCommands.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#111827] dark:text-[#F0F3F6]">
                  No commands yet
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">
                  Record audio or try one of the multilingual examples above — everything saves instantly to your local workspace.
                </p>
              </div>
            ) : (
              filteredCommands.map((cmd) => {
                const dirT = detectTextDirection(cmd.transcript, cmd.detectedLanguage);
                const dirR = detectTextDirection(cmd.assistantReply, cmd.detectedLanguage);
                return (
                  <div key={cmd.id} className="p-4 hover:bg-[#F9FAFB] dark:hover:bg-[#1B222C] space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <p
                        dir={dirT}
                        className={`text-sm font-medium text-[#111827] dark:text-[#F0F3F6] ${getScriptFontClass(
                          cmd.transcript,
                          cmd.detectedLanguage,
                        )} ${dirT === 'rtl' ? 'text-right flex-1' : ''}`}
                      >
                        {cmd.transcript}
                      </p>
                      <span className="text-xs text-[#64748B] dark:text-[#8B97A6] whitespace-nowrap shrink-0 tabular-nums">
                        {formatRelativeTime(cmd.createdAt)}
                      </span>
                    </div>

                    <p
                      dir={dirR}
                      className={`text-xs text-[#526071] dark:text-[#9CA8B8] ${getScriptFontClass(
                        cmd.assistantReply,
                        cmd.detectedLanguage,
                      )} ${dirR === 'rtl' ? 'text-right' : ''}`}
                    >
                      {cmd.assistantReply}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-[#64748B] dark:text-[#8B97A6] capitalize">
                        {cmd.mode} · {cmd.detectedLanguageName || getLanguageLabel(cmd.detectedLanguage)}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void handleSpeak(cmd)}
                          className="inline-flex items-center gap-1 text-xs text-[#526071] dark:text-[#8B97A6] hover:text-[#0F766E] cursor-pointer"
                        >
                          {speakingId === cmd.id ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>{speakingId === cmd.id ? 'Stop' : 'Speak'}</span>
                        </button>
                        {cmd.linkedEntityType && (
                          <button
                            type="button"
                            onClick={() => openLinkedItem(cmd)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
                          >
                            <span>Open</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onDeleteCommand(cmd.id)}
                          aria-label="Delete command"
                          className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Live Action Log</h3>
              <button
                type="button"
                onClick={() => onNavigate('actions')}
                className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            {recentActionLogs.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">
                No device or MacroDroid actions sent yet.
              </p>
            ) : (
              <div className="divide-y divide-[#ECEFF3] dark:divide-[#202731]">
                {recentActionLogs.map((log) => (
                  <div key={log.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[#111827] dark:text-[#F0F3F6] truncate">
                        {log.ruleName}
                      </p>
                      <span
                        className={`text-[11px] font-mono tabular-nums shrink-0 ${
                          log.status === 'success'
                            ? 'text-[#0F766E] dark:text-[#5EEAD4]'
                            : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                        }`}
                      >
                        {log.deliveryMode === 'no-cors'
                          ? 'no-cors'
                          : log.httpStatus
                            ? `HTTP ${log.httpStatus}`
                            : log.status}
                      </span>
                    </div>
                    {log.triggeredUrl && (
                      <p className="text-[11px] font-mono text-[#64748B] dark:text-[#8B97A6] break-all line-clamp-2">
                        {log.triggeredUrl}
                      </p>
                    )}
                    <p className="text-[11px] text-[#64748B] dark:text-[#8B97A6]">
                      {formatRelativeTime(log.createdAt)}
                      {!log.triggeredUrl && log.responsePreview ? ` · ${log.responsePreview}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Recent Prescriptions</h3>
              <button
                type="button"
                onClick={() => onNavigate('doctor')}
                className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
              >
                Open
              </button>
            </div>
            {summary.recentPrescriptions.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">No prescriptions yet.</p>
            ) : (
              <div className="divide-y divide-[#ECEFF3] dark:divide-[#202731]">
                {summary.recentPrescriptions.map((rx) => (
                  <button
                    key={rx.id}
                    type="button"
                    onClick={() => onNavigate('doctor', { entityId: rx.id })}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{rx.patientName}</p>
                      <p className="text-xs text-[#64748B] font-mono tabular-nums truncate">
                        {rx.rxNumber} · {rx.medications.length} meds
                      </p>
                    </div>
                    <FileText className="w-4 h-4 text-[#64748B] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Latest Emails</h3>
              <button
                type="button"
                onClick={() => onNavigate('office', { officeTab: 'emails' })}
                className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
              >
                Open
              </button>
            </div>
            {summary.recentEmails.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">No drafts yet.</p>
            ) : (
              <div className="divide-y divide-[#ECEFF3] dark:divide-[#202731]">
                {summary.recentEmails.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => onNavigate('office', { officeTab: 'emails', entityId: em.id })}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p
                        dir={detectTextDirection(em.subject, em.language)}
                        className={`text-sm font-medium truncate ${getScriptFontClass(em.subject, em.language)}`}
                      >
                        {em.subject}
                      </p>
                      <p className="text-xs text-[#64748B] capitalize truncate">
                        {em.status} · {getLanguageLabel(em.language)}
                      </p>
                    </div>
                    <Mail className="w-4 h-4 text-[#64748B] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Upcoming Tasks</h3>
              <button
                type="button"
                onClick={() => onNavigate('office', { officeTab: 'tasks' })}
                className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
              >
                Open
              </button>
            </div>
            {summary.recentTasks.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">No tasks yet.</p>
            ) : (
              <div className="divide-y divide-[#ECEFF3] dark:divide-[#202731]">
                {summary.recentTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onNavigate('office', { officeTab: 'tasks', entityId: t.id })}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p
                        dir={detectTextDirection(t.title, t.language)}
                        className={`text-sm font-medium truncate ${
                          t.status === 'done' ? 'line-through text-[#64748B]' : ''
                        } ${getScriptFontClass(t.title, t.language)}`}
                      >
                        {t.title}
                      </p>
                      <p className="text-xs text-[#64748B] capitalize tabular-nums">
                        {t.priority} priority{t.dueDate ? ` · Due ${t.dueDate}` : ''}
                      </p>
                    </div>
                    <SquareCheck className="w-4 h-4 text-[#64748B] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </section>
    </div>
  );
}
