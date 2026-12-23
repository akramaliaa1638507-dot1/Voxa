import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Languages,
  Loader2,
  MailPlus,
  Plus,
  Save,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VoiceComposer } from './VoiceComposer.tsx';
import { OutputActionBar } from './OutputActionBar.tsx';
import { aiRefineEmail } from '../lib/aiClient.ts';
import { speakTextWithGemini, stopActiveAudio } from '../lib/audio.ts';
import {
  TRANSLATION_TARGET_LANGUAGES,
  detectTextDirection,
  getLanguageLabel,
  getScriptFontClass,
} from '../lib/languages.ts';
import { officeModule } from '../modules/builtin/officeModule.ts';
import type {
  EmailDraftRecord,
  LanguageOption,
  OfficeTab,
  TaskRecord,
  UserSettings,
} from '../types.ts';

interface OfficeModeViewProps {
  emails: EmailDraftRecord[];
  tasks: TaskRecord[];
  settings: UserSettings;
  language: LanguageOption;
  activeTab: OfficeTab;
  selectedId?: string | null;
  onTabChange: (tab: OfficeTab) => void;
  onLanguageChange: (lang: LanguageOption) => void;
  onRunOfficeVoice: (transcript: string) => Promise<{
    createdEmail?: EmailDraftRecord | null;
    createdTask?: TaskRecord | null;
    assistantReply: string;
  }>;
  onSaveEmail: (
    payload: Omit<EmailDraftRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<EmailDraftRecord>;
  onDeleteEmail: (id: string) => Promise<void>;
  onCreateTask: (
    payload: Omit<TaskRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<TaskRecord>;
  onUpdateTask: (id: string, patch: Partial<TaskRecord>) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
}

interface DraftEmailForm {
  id?: string;
  toAddress: string;
  ccAddress: string;
  subject: string;
  body: string;
  tone: string;
  language: string;
  status: string;
}

function emptyEmail(): DraftEmailForm {
  return {
    toAddress: '',
    ccAddress: '',
    subject: '',
    body: '',
    tone: 'formal',
    language: 'en',
    status: 'draft',
  };
}

export function OfficeModeView({
  emails,
  tasks,
  settings,
  language,
  activeTab,
  selectedId,
  onTabChange,
  onLanguageChange,
  onRunOfficeVoice,
  onSaveEmail,
  onDeleteEmail,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}: OfficeModeViewProps) {
  const [emailForm, setEmailForm] = useState<DraftEmailForm>(emptyEmail);
  const [translateTarget, setTranslateTarget] = useState(settings.targetTranslateLanguage || 'ur');
  const [emailFilter, setEmailFilter] = useState<'all' | 'draft' | 'sent'>('all');
  const [taskFilter, setTaskFilter] = useState<'all' | 'todo' | 'in_progress' | 'done'>('all');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [isVoiceBusy, setIsVoiceBusy] = useState(false);
  const [isRefining, setIsRefining] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedId || activeTab !== 'emails') return;
    const found = emails.find((e) => e.id === selectedId);
    if (found) loadEmail(found);
  }, [selectedId, activeTab, emails]);

  const loadEmail = (em: EmailDraftRecord) => {
    setEmailForm({
      id: em.id,
      toAddress: em.toAddress,
      ccAddress: em.ccAddress,
      subject: em.subject,
      body: em.body,
      tone: em.tone,
      language: em.language || 'en',
      status: em.status,
    });
    setFeedback(null);
  };

  const handleVoiceSubmit = async (transcript: string) => {
    setIsVoiceBusy(true);
    setFeedback(null);
    try {
      const out = await onRunOfficeVoice(transcript);
      if (out.createdEmail) {
        onTabChange('emails');
        loadEmail(out.createdEmail);
      } else if (out.createdTask) {
        onTabChange('tasks');
      }
      setFeedback({ type: 'ok', text: out.assistantReply });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Voice command failed.' });
      throw err;
    } finally {
      setIsVoiceBusy(false);
    }
  };

  const handleRefineEmail = async (action: 'polish' | 'translate' | 'shorten' | 'expand') => {
    if (!emailForm.subject.trim() && !emailForm.body.trim()) {
      setFeedback({ type: 'err', text: 'Write or dictate an email subject or message first.' });
      return;
    }
    setIsRefining(action);
    setFeedback(null);
    try {
      const refined = await aiRefineEmail({
        subject: emailForm.subject,
        body: emailForm.body,
        tone: emailForm.tone,
        action,
        targetLanguage: action === 'translate' ? getLanguageLabel(translateTarget) : 'auto',
        officeSignature: settings.officeSignature,
      });
      setEmailForm((prev) => ({
        ...prev,
        subject: refined.subject || prev.subject,
        body: refined.body || prev.body,
        language: action === 'translate' ? translateTarget : refined.language || prev.language,
      }));
      setFeedback({
        type: 'ok',
        text:
          action === 'translate'
            ? `Translated email to ${getLanguageLabel(translateTarget)}.`
            : 'Draft updated. Review and save when ready.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Refinement failed.' });
    } finally {
      setIsRefining(null);
    }
  };

  const handleSaveEmailClick = async (statusOverride?: string) => {
    if (!emailForm.subject.trim()) {
      setFeedback({ type: 'err', text: 'Email subject is required.' });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      const saved = await onSaveEmail({
        id: emailForm.id,
        toAddress: emailForm.toAddress.trim(),
        ccAddress: emailForm.ccAddress.trim(),
        subject: emailForm.subject.trim(),
        body: emailForm.body,
        tone: emailForm.tone,
        language: emailForm.language,
        status: statusOverride ?? emailForm.status,
        rawDictation: '',
      });
      loadEmail(saved);
      setFeedback({
        type: 'ok',
        text: statusOverride === 'sent' ? 'Marked email as sent.' : 'Email draft saved locally.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEmailClick = async (id: string) => {
    await onDeleteEmail(id);
    if (emailForm.id === id) setEmailForm(emptyEmail());
    setFeedback({ type: 'ok', text: 'Email draft deleted.' });
  };

  const handleCopyEmail = async () => {
    const content = `To: ${emailForm.toAddress}\nSubject: ${emailForm.subject}\n\n${emailForm.body}`;
    await navigator.clipboard.writeText(content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleSpeakEmail = async () => {
    if (isSpeaking) {
      stopActiveAudio();
      setIsSpeaking(false);
      return;
    }
    const text = `${emailForm.subject}. ${emailForm.body}`.trim();
    if (!text) return;
    setIsSpeaking(true);
    try {
      await speakTextWithGemini(text, emailForm.language, settings.preferredVoice);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Playback failed.' });
    } finally {
      setIsSpeaking(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const isRtl = detectTextDirection(newTaskTitle) === 'rtl';
    await onCreateTask({
      title: newTaskTitle.trim(),
      description: '',
      priority: newTaskPriority,
      status: 'todo',
      dueDate: newTaskDue,
      category: 'office',
      language: isRtl ? 'ur' : language === 'auto' ? 'en' : language,
    });
    setNewTaskTitle('');
    setNewTaskDue('');
  };

  const filteredEmails = useMemo(
    () => emails.filter((em) => emailFilter === 'all' || em.status === emailFilter),
    [emails, emailFilter],
  );

  const filteredTasks = useMemo(
    () => tasks.filter((t) => taskFilter === 'all' || t.status === taskFilter),
    [tasks, taskFilter],
  );

  const emailDir = detectTextDirection(emailForm.body || emailForm.subject, emailForm.language);
  const emailFont = getScriptFontClass(emailForm.body || emailForm.subject, emailForm.language);
  const mailtoHref = `mailto:${encodeURIComponent(emailForm.toAddress)}?subject=${encodeURIComponent(
    emailForm.subject,
  )}&body=${encodeURIComponent(emailForm.body)}`;

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
              Office Mode — Multilingual Email &amp; Tasks
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#8B97A6] mt-1">
              Draft emails or schedule tasks in any language, then polish tone or translate into any target language.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ECEFF3] dark:bg-[#161B22] self-start sm:self-auto">
            <button
              type="button"
              onClick={() => onTabChange('emails')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                activeTab === 'emails'
                  ? 'bg-white dark:bg-[#242C37] text-[#111827] dark:text-[#F0F3F6] shadow-xs'
                  : 'text-[#526071] dark:text-[#8B97A6]'
              }`}
            >
              Email Drafts ({emails.length})
            </button>
            <button
              type="button"
              onClick={() => onTabChange('tasks')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                activeTab === 'tasks'
                  ? 'bg-white dark:bg-[#242C37] text-[#111827] dark:text-[#F0F3F6] shadow-xs'
                  : 'text-[#526071] dark:text-[#8B97A6]'
              }`}
            >
              Tasks ({tasks.filter((t) => t.status !== 'done').length})
            </button>
          </div>
        </div>

        <VoiceComposer
          compact
          placeholder="Ask to draft an email or create a task in any language..."
          submitLabel="Create"
          language={language}
          onLanguageChange={onLanguageChange}
          onSubmit={handleVoiceSubmit}
          isBusy={isVoiceBusy}
          examples={officeModule.examplePrompts}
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

      {activeTab === 'emails' ? (
        <section className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] overflow-hidden">
            <div className="p-4 border-b border-[#ECEFF3] dark:border-[#202731] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#F1F3F6] dark:bg-[#0D1117]">
                {(['all', 'draft', 'sent'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setEmailFilter(f)}
                    className={`px-2.5 py-1 text-xs font-medium capitalize rounded-md cursor-pointer ${
                      emailFilter === f
                        ? 'bg-white dark:bg-[#242C37] text-[#111827] dark:text-[#F0F3F6] shadow-xs'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setEmailForm(emptyEmail())}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
              >
                <MailPlus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>

            <div className="divide-y divide-[#ECEFF3] dark:divide-[#202731] max-h-[540px] overflow-y-auto">
              {filteredEmails.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">No email drafts yet.</div>
              ) : (
                filteredEmails.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => loadEmail(em)}
                    className={`w-full p-4 text-left space-y-1 cursor-pointer ${
                      emailForm.id === em.id
                        ? 'bg-[#F0FDFA] dark:bg-[#0D2624]'
                        : 'hover:bg-[#F9FAFB] dark:hover:bg-[#1B222C]'
                    }`}
                  >
                    <p
                      dir={detectTextDirection(em.subject, em.language)}
                      className={`text-sm font-medium truncate ${getScriptFontClass(em.subject, em.language)}`}
                    >
                      {em.subject}
                    </p>
                    <p className="text-xs text-[#64748B] truncate">
                      {em.toAddress || 'No recipient'} · {em.status} · {getLanguageLabel(em.language)}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-6 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">To</span>
                <input
                  type="text"
                  value={emailForm.toAddress}
                  onChange={(e) => setEmailForm((p) => ({ ...p, toAddress: e.target.value }))}
                  placeholder="recipient@company.com"
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Tone</span>
                <select
                  value={emailForm.tone}
                  onChange={(e) => setEmailForm((p) => ({ ...p, tone: e.target.value }))}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm capitalize"
                >
                  <option value="formal">Formal</option>
                  <option value="warm">Warm</option>
                  <option value="concise">Concise</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Subject</span>
              <input
                type="text"
                dir={emailDir}
                value={emailForm.subject}
                onChange={(e) => setEmailForm((p) => ({ ...p, subject: e.target.value }))}
                placeholder="Subject line"
                className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm ${emailFont}`}
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'polish', label: 'Polish Tone' },
                    { id: 'shorten', label: 'Shorten' },
                    { id: 'expand', label: 'Expand' },
                  ] as const
                ).map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    disabled={Boolean(isRefining)}
                    onClick={() => void handleRefineEmail(act.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] hover:border-[#0F766E] cursor-pointer whitespace-nowrap"
                  >
                    {isRefining === act.id && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{act.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Translate email target language"
                  value={translateTarget}
                  onChange={(e) => setTranslateTarget(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117]"
                >
                  {TRANSLATION_TARGET_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={Boolean(isRefining)}
                  onClick={() => void handleRefineEmail('translate')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#0F766E] text-[#0F766E] dark:text-[#5EEAD4] hover:bg-[#F0FDFA] dark:hover:bg-[#0D2624] cursor-pointer whitespace-nowrap"
                >
                  {isRefining === 'translate' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Languages className="w-3.5 h-3.5" />
                  )}
                  <span>Translate</span>
                </button>
              </div>
            </div>

            <textarea
              rows={10}
              dir={emailDir}
              value={emailForm.body}
              onChange={(e) => setEmailForm((p) => ({ ...p, body: e.target.value }))}
              placeholder="Write your email or speak above to generate a complete draft..."
              className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] p-4 text-sm leading-relaxed resize-y ${emailFont}`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSaveEmailClick()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Draft</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSaveEmailClick('sent')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Mark Sent</span>
                </button>
                {emailForm.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteEmailClick(emailForm.id!)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSpeakEmail}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#526071] hover:text-[#0F766E] cursor-pointer whitespace-nowrap"
                >
                  {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{isSpeaking ? 'Stop' : 'Speak'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyEmail()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#526071] cursor-pointer whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline whitespace-nowrap"
                >
                  <span>Mail App</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
            <div className="pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
              <OutputActionBar
                compact
                shareText={`Subject: ${emailForm.subject}\n\n${emailForm.body}`}
                printLabel="Print"
                pdfLabel="Download PDF"
              />
            </div>
          </div>
        </section>
      ) : (
        <section className="space-y-5">
          <form
            onSubmit={handleAddTask}
            className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
          >
            <input
              type="text"
              dir={detectTextDirection(newTaskTitle)}
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add a task in any language..."
              className={`flex-1 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm ${getScriptFontClass(
                newTaskTitle,
              )}`}
            />
            <select
              value={newTaskPriority}
              onChange={(e) => setNewTaskPriority(e.target.value as 'high' | 'medium' | 'low')}
              className="rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
            <input
              type="date"
              value={newTaskDue}
              onChange={(e) => setNewTaskDue(e.target.value)}
              className="rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Task</span>
            </button>
          </form>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ECEFF3] dark:bg-[#161B22] w-fit">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'todo', label: 'To Do' },
                { id: 'in_progress', label: 'In Progress' },
                { id: 'done', label: 'Done' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTaskFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  taskFilter === f.id
                    ? 'bg-white dark:bg-[#242C37] text-[#111827] dark:text-[#F0F3F6] shadow-xs'
                    : 'text-[#526071] dark:text-[#8B97A6]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
            {filteredTasks.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#64748B]">No tasks in this view.</div>
            ) : (
              filteredTasks.map((task) => {
                const dir = detectTextDirection(task.title, task.language);
                return (
                  <div
                    key={task.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F9FAFB] dark:hover:bg-[#1B222C]"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' })
                        }
                        aria-label="Toggle task completion"
                        className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                          task.status === 'done'
                            ? 'bg-[#0F766E] border-[#0F766E] text-white'
                            : 'border-[#CBD5E1] dark:border-[#475569]'
                        }`}
                      >
                        {task.status === 'done' && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <div className="min-w-0 space-y-0.5">
                        <p
                          dir={dir}
                          className={`text-sm font-medium ${
                            task.status === 'done' ? 'line-through text-[#64748B]' : ''
                          } ${getScriptFontClass(task.title, task.language)}`}
                        >
                          {task.title}
                        </p>
                        {task.description && (
                          <p className="text-xs text-[#526071] dark:text-[#9CA8B8]">{task.description}</p>
                        )}
                        <p className="text-xs text-[#64748B] capitalize tabular-nums">
                          {task.priority} priority · {task.status.replace('_', ' ')}
                          {task.dueDate ? ` · Due ${task.dueDate}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateTask(task.id, {
                            status:
                              task.status === 'todo'
                                ? 'in_progress'
                                : task.status === 'in_progress'
                                  ? 'done'
                                  : 'todo',
                          })
                        }
                        className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
                      >
                        {task.status === 'todo'
                          ? 'Start'
                          : task.status === 'in_progress'
                            ? 'Complete'
                            : 'Reopen'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteTask(task.id)}
                        aria-label="Delete task"
                        className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}
    </div>
  );
}
