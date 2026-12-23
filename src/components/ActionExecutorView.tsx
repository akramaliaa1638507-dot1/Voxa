import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Play,
  Plus,
  Trash2,
  Webhook,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { VoiceComposer } from './VoiceComposer.tsx';
import { ScheduledTasksPanel } from './ScheduledTasksPanel.tsx';
import { BUILTIN_APP_ACTIONS } from '../lib/webhookClient.ts';
import { actionExecutorModule } from '../modules/builtin/actionExecutorModule.ts';
import {
  formatRelativeTime,
  type ActionLogRecord,
  type AssistantLaunchAction,
  type BuiltInAppActionId,
  type LanguageOption,
  type ScheduledVoiceTaskRecord,
  type WebhookRule,
} from '../types.ts';

interface ActionExecutorViewProps {
  rules: WebhookRule[];
  logs: ActionLogRecord[];
  scheduledTasks: ScheduledVoiceTaskRecord[];
  macrodroidWebhookUrl: string;
  language: LanguageOption;
  onLanguageChange: (lang: LanguageOption) => void;
  onSaveRule: (
    payload: Omit<WebhookRule, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
  onExecuteTranscript: (
    transcript: string,
  ) => Promise<{ message: string; ok: boolean; launchAction?: AssistantLaunchAction }>;
  onTestRule: (rule: WebhookRule) => Promise<{ message: string; ok: boolean }>;
  onClearLogs: () => Promise<void>;
  onCreateScheduledTask: (
    payload: Omit<ScheduledVoiceTaskRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onRunScheduledTask: (task: ScheduledVoiceTaskRecord) => Promise<void>;
  onCancelScheduledTask: (id: string) => Promise<void>;
  onDeleteScheduledTask: (id: string) => Promise<void>;
}

interface RuleFormState {
  id?: string;
  name: string;
  description: string;
  triggersText: string;
  targetType: 'app_action' | 'webhook';
  appActionId: BuiltInAppActionId;
  webhookUrl: string;
  httpMethod: 'POST' | 'GET' | 'PUT';
  payloadTemplate: string;
  customHeaderName: string;
  customHeaderValue: string;
  enabled: boolean;
  sensitive: boolean;
}

const EMPTY_FORM: RuleFormState = {
  name: '',
  description: '',
  triggersText: '',
  targetType: 'webhook',
  appActionId: 'open_settings',
  webhookUrl: '',
  httpMethod: 'POST',
  payloadTemplate:
    '{\n  "action": "{{action}}",\n  "command": "{{transcript}}",\n  "language": "{{language}}",\n  "timestamp": "{{timestamp}}"\n}',
  customHeaderName: '',
  customHeaderValue: '',
  enabled: true,
  sensitive: false,
};

export function ActionExecutorView({
  rules,
  logs,
  scheduledTasks,
  macrodroidWebhookUrl,
  language,
  onLanguageChange,
  onSaveRule,
  onDeleteRule,
  onExecuteTranscript,
  onTestRule,
  onClearLogs,
  onCreateScheduledTask,
  onRunScheduledTask,
  onCancelScheduledTask,
  onDeleteScheduledTask,
}: ActionExecutorViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<RuleFormState>(EMPTY_FORM);
  const [isRunning, setIsRunning] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [launchAction, setLaunchAction] = useState<AssistantLaunchAction | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const openNewRule = (type: 'app_action' | 'webhook' = 'webhook') => {
    setForm({ ...EMPTY_FORM, targetType: type });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditRule = (rule: WebhookRule) => {
    setForm({
      id: rule.id,
      name: rule.name,
      description: rule.description,
      triggersText: rule.triggers.join(', '),
      targetType: rule.targetType,
      appActionId: rule.appActionId || 'open_settings',
      webhookUrl: rule.webhookUrl || '',
      httpMethod: rule.httpMethod || 'POST',
      payloadTemplate: rule.payloadTemplate || EMPTY_FORM.payloadTemplate,
      customHeaderName: rule.customHeaderName || '',
      customHeaderValue: rule.customHeaderValue || '',
      enabled: rule.enabled,
      sensitive: Boolean(rule.sensitive),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Give this action a clear name.');
      return;
    }
    const triggers = form.triggersText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (triggers.length === 0) {
      setFormError('Add at least one spoken phrase or trigger keyword.');
      return;
    }
    if (form.targetType === 'webhook') {
      try {
        const u = new URL(form.webhookUrl.trim());
        if (u.protocol !== 'https:' && u.protocol !== 'http:') {
          setFormError('Webhook URL must start with https:// or http://');
          return;
        }
      } catch {
        setFormError('Enter a valid webhook URL (for example, https://hooks.zapier.com/...).');
        return;
      }
    }

    setFormError(null);
    await onSaveRule({
      id: form.id,
      name: form.name.trim(),
      description: form.description.trim(),
      triggers,
      targetType: form.targetType,
      appActionId: form.targetType === 'app_action' ? form.appActionId : undefined,
      webhookUrl: form.targetType === 'webhook' ? form.webhookUrl.trim() : undefined,
      httpMethod: form.targetType === 'webhook' ? form.httpMethod : undefined,
      payloadTemplate: form.targetType === 'webhook' ? form.payloadTemplate : undefined,
      customHeaderName: form.targetType === 'webhook' ? form.customHeaderName.trim() : undefined,
      customHeaderValue: form.targetType === 'webhook' ? form.customHeaderValue : undefined,
      enabled: form.enabled,
      sensitive: form.sensitive,
    });
    setModalOpen(false);
    setNotice({ ok: true, text: `Saved action rule "${form.name.trim()}".` });
  };

  const handleRunVoice = async (transcript: string) => {
    setIsRunning(true);
    setNotice(null);
    setLaunchAction(null);
    try {
      const result = await onExecuteTranscript(transcript);
      setNotice({ ok: result.ok, text: result.message });
      if (result.launchAction) {
        setLaunchAction(result.launchAction);
      }
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Execution failed.' });
      throw err;
    } finally {
      setIsRunning(false);
    }
  };

  const handleTest = async (rule: WebhookRule) => {
    setTestingId(rule.id);
    setNotice(null);
    try {
      const res = await onTestRule(rule);
      setNotice({ ok: res.ok, text: res.message });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Test failed.' });
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header & Voice Trigger Tester */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
              Universal Mobile &amp; Web Assistant
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#8B97A6] mt-1 max-w-2xl">
              Search Google or YouTube, open websites, start WhatsApp chats/calls, control app panels, or trigger MacroDroid/Zapier/n8n HTTP webhooks by voice in any language.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openNewRule('app_action')}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] cursor-pointer whitespace-nowrap"
            >
              Add App Action
            </button>
            <button
              type="button"
              onClick={() => openNewRule('webhook')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Webhook</span>
            </button>
          </div>
        </div>

        <VoiceComposer
          compact
          placeholder='Say "Open YouTube and play...", "Open Claude and send Hi", "Turn on Wi-Fi", or "At 4:00 PM open Claude and send Hi"...'
          submitLabel="Execute"
          language={language}
          onLanguageChange={onLanguageChange}
          onSubmit={handleRunVoice}
          isBusy={isRunning}
          examples={[
            { label: 'YouTube Play', lang: 'en', text: 'Open YouTube and play Surah Yasin' },
            { label: 'Claude Send', lang: 'en', text: 'Open Claude and send Hi' },
            { label: 'Schedule 4 PM', lang: 'en', text: 'At 4:00 PM open Claude and send Hi' },
            { label: 'In 10 Min', lang: 'en', text: 'In 10 minutes remind me to call Ali' },
            ...actionExecutorModule.examplePrompts.slice(0, 2),
          ]}
        />

        {launchAction && (
          <div className="rounded-xl border border-[#CCFBF1] dark:border-[#134E4A] bg-[#F0FDFA] dark:bg-[#0D2624] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] capitalize">
                Ready · {launchAction.kind.replace('_', ' ')}
                {launchAction.webhookDispatched && launchAction.webhookStatus
                  ? ` · MacroDroid: ${launchAction.webhookStatus}`
                  : ''}
              </p>
              <p className="text-sm font-medium text-[#111827] dark:text-[#F0F3F6] truncate">
                {launchAction.summary}
              </p>
              {launchAction.dynamicParams && (
                <p className="text-[11px] font-mono text-[#526071] dark:text-[#9CA8B8] truncate">
                  ?action={launchAction.dynamicParams.action}
                  &amp;app={launchAction.dynamicParams.app}
                  &amp;query={launchAction.dynamicParams.query}
                  &amp;button={launchAction.dynamicParams.button}
                </p>
              )}
            </div>
            {launchAction.url && (
              <a
                href={launchAction.url}
                target={
                  launchAction.kind === 'phone_call' || launchAction.kind === 'email'
                    ? undefined
                    : '_blank'
                }
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white whitespace-nowrap shrink-0"
              >
                <span>{launchAction.label}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {notice && (
          <div
            className={`rounded-lg px-4 py-2.5 text-xs border ${
              notice.ok
                ? 'border-[#CCFBF1] dark:border-[#134E4A] bg-[#F0FDFA] dark:bg-[#0D2624] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2A1515] text-[#B91C1C] dark:text-[#FCA5A5]'
            }`}
            role="status"
          >
            {notice.text}
          </div>
        )}
      </section>

      <ScheduledTasksPanel
        tasks={scheduledTasks}
        macrodroidConfigured={Boolean(macrodroidWebhookUrl.trim())}
        onCreateTask={onCreateScheduledTask}
        onRunNow={onRunScheduledTask}
        onCancelTask={onCancelScheduledTask}
        onDeleteTask={onDeleteScheduledTask}
      />

      {/* Beginner-Friendly 3-Step Setup Guide */}
      <section className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
            Quick 3-Step Webhook Setup Guide
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">
            No coding needed. Connect VoxaOS voice commands to any automation tool in under two minutes.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6 pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-[#0F766E] dark:text-[#5EEAD4] tabular-nums">01.</p>
            <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Create a Webhook URL
            </h3>
            <p className="text-xs leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
              Open Zapier, Make, n8n, or your own server and choose &ldquo;Catch Hook / Incoming Webhook&rdquo;. Copy the generated <span className="font-mono">https://</span> URL.
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-[#0F766E] dark:text-[#5EEAD4] tabular-nums">02.</p>
            <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Add Your Voice Phrase
            </h3>
            <p className="text-xs leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
              Click <strong>Add Webhook</strong>, paste your URL, and add short spoken phrases in any language (such as &ldquo;manage files&rdquo;, &ldquo;open settings&rdquo;, or &ldquo;send daily report&rdquo;).
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-[#0F766E] dark:text-[#5EEAD4] tabular-nums">03.</p>
            <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Test &amp; Speak From Anywhere
            </h3>
            <p className="text-xs leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
              Click <strong>Test</strong> on your rule to confirm delivery, then speak that phrase from the Command Center whenever you want it to run automatically.
            </p>
          </div>
        </div>
      </section>

      {/* Active Rules Table */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6]">
            Action &amp; Webhook Rules ({rules.length})
          </h2>
        </div>

        <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
          {rules.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              No action rules yet. Click &ldquo;Add Webhook&rdquo; or &ldquo;Add App Action&rdquo; above.
            </div>
          ) : (
            rules.map((rule) => (
              <div
                key={rule.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#F9FAFB] dark:hover:bg-[#1B222C]"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 text-[#111827] dark:text-[#F0F3F6]">
                    {rule.targetType === 'webhook' ? (
                      <Webhook className="w-4 h-4 text-[#0F766E] dark:text-[#5EEAD4] shrink-0" />
                    ) : (
                      <Zap className="w-4 h-4 text-[#0F766E] dark:text-[#5EEAD4] shrink-0" />
                    )}
                    <p className="text-sm font-semibold truncate">{rule.name}</p>
                    <span className="text-xs text-[#64748B] dark:text-[#8B97A6]">
                      · {rule.targetType === 'webhook' ? `${rule.httpMethod || 'POST'} Webhook` : 'App Action'}
                      · {rule.enabled ? 'Enabled' : 'Paused'}
                      {rule.sensitive ? ' · PIN protected' : ''}
                    </span>
                  </div>
                  {rule.description && (
                    <p className="text-xs text-[#526071] dark:text-[#9CA8B8]">{rule.description}</p>
                  )}
                  <p className="text-xs text-[#64748B] dark:text-[#8B97A6] truncate">
                    Triggers: {rule.triggers.join(' · ')}
                  </p>
                  {rule.targetType === 'webhook' && rule.webhookUrl && (
                    <p className="text-xs font-mono text-[#64748B] truncate max-w-xl">
                      {rule.webhookUrl}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={testingId === rule.id}
                    onClick={() => void handleTest(rule)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] text-[#111827] dark:text-[#F0F3F6] hover:border-[#0F766E] cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3 h-3" />
                    <span>{testingId === rule.id ? 'Testing...' : 'Test'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveRule({
                        ...rule,
                        enabled: !rule.enabled,
                      })
                    }
                    className="text-xs font-medium text-[#526071] dark:text-[#8B97A6] hover:text-[#111827] dark:hover:text-[#F0F3F6] cursor-pointer"
                  >
                    {rule.enabled ? 'Pause' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditRule(rule)}
                    className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteRule(rule.id)}
                    aria-label={`Delete ${rule.name}`}
                    className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Execution History */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6]">
            Execution History ({logs.length})
          </h2>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearLogs()}
              className="text-xs text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
            >
              Clear History
            </button>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              No actions executed yet. Test any rule above or speak a trigger phrase.
            </div>
          ) : (
            logs.slice(0, 25).map((log) => (
              <div key={log.id} className="p-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  {log.status === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-[#0F766E] dark:text-[#5EEAD4] mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-[#B91C1C] dark:text-[#F87171] mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-[#111827] dark:text-[#F0F3F6]">
                      {log.ruleName}
                      {log.httpStatus ? (
                        <span className="ml-2 text-xs font-mono tabular-nums text-[#64748B]">
                          HTTP {log.httpStatus}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs text-[#526071] dark:text-[#9CA8B8] truncate">
                      Phrase: &ldquo;{log.spokenText}&rdquo; · {log.responsePreview}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-[#64748B] whitespace-nowrap shrink-0 tabular-nums">
                  {formatRelativeTime(log.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Rule Editor Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rule-modal-title"
        >
          <div className="w-full max-w-xl rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECEFF3] dark:border-[#202731]">
              <h2 id="rule-modal-title" className="text-base font-semibold">
                {form.id ? 'Edit Action Rule' : 'Add Action or Webhook Rule'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-[#64748B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-6 space-y-4">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ECEFF3] dark:bg-[#0D1117] w-fit">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, targetType: 'webhook' }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    form.targetType === 'webhook'
                      ? 'bg-white dark:bg-[#242C37] text-[#111827] dark:text-[#F0F3F6] shadow-xs'
                      : 'text-[#64748B]'
                  }`}
                >
                  HTTP Webhook
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, targetType: 'app_action' }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    form.targetType === 'app_action'
                      ? 'bg-white dark:bg-[#242C37] text-[#111827] dark:text-[#F0F3F6] shadow-xs'
                      : 'text-[#64748B]'
                  }`}
                >
                  Built-in App Action
                </button>
              </div>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Action Name</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder={form.targetType === 'webhook' ? 'e.g. Send Slack Alert' : 'e.g. Open Settings'}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                  Voice Trigger Phrases (comma separated, any language)
                </span>
                <input
                  type="text"
                  value={form.triggersText}
                  onChange={(e) => setForm((p) => ({ ...p, triggersText: e.target.value }))}
                  placeholder="open settings, manage files, send report, سیٹنگز"
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>

              {form.targetType === 'app_action' ? (
                <label className="space-y-1 block">
                  <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                    Built-in Action
                  </span>
                  <select
                    value={form.appActionId}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, appActionId: e.target.value as BuiltInAppActionId }))
                    }
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                  >
                    {BUILTIN_APP_ACTIONS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label} — {a.description}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <>
                  <div className="grid sm:grid-cols-4 gap-3">
                    <label className="sm:col-span-3 space-y-1 block">
                      <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                        Webhook URL
                      </span>
                      <input
                        type="url"
                        value={form.webhookUrl}
                        onChange={(e) => setForm((p) => ({ ...p, webhookUrl: e.target.value }))}
                        placeholder="https://hooks.zapier.com/hooks/catch/..."
                        className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                        Method
                      </span>
                      <select
                        value={form.httpMethod}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, httpMethod: e.target.value as 'POST' | 'GET' | 'PUT' }))
                        }
                        className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
                      >
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                        <option value="GET">GET</option>
                      </select>
                    </label>
                  </div>

                  {form.httpMethod !== 'GET' && (
                    <label className="space-y-1 block">
                      <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                        JSON Body Template (supports {'{{transcript}}'}, {'{{language}}'}, {'{{action}}'}, {'{{timestamp}}'})
                      </span>
                      <textarea
                        rows={4}
                        value={form.payloadTemplate}
                        onChange={(e) => setForm((p) => ({ ...p, payloadTemplate: e.target.value }))}
                        className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] p-3 text-xs font-mono resize-y"
                      />
                    </label>
                  )}

                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className="space-y-1 block">
                      <span className="text-xs text-[#64748B]">Optional Header Name</span>
                      <input
                        type="text"
                        value={form.customHeaderName}
                        onChange={(e) => setForm((p) => ({ ...p, customHeaderName: e.target.value }))}
                        placeholder="e.g. X-Webhook-Token"
                        className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs font-mono"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs text-[#64748B]">Optional Header Value</span>
                      <input
                        type="password"
                        value={form.customHeaderValue}
                        onChange={(e) => setForm((p) => ({ ...p, customHeaderValue: e.target.value }))}
                        placeholder="Saved locally in your browser"
                        className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-xs font-mono"
                      />
                    </label>
                  </div>
                </>
              )}

              <label className="space-y-1 block">
                <span className="text-xs text-[#64748B]">Short Description (optional)</span>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="What does this action do?"
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-[#526071] dark:text-[#9CA8B8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.sensitive}
                  onChange={(e) => setForm((p) => ({ ...p, sensitive: e.target.checked }))}
                  className="rounded border-[#CBD5E1]"
                />
                <span>Require Secret Voice Passcode when hands-free PIN is configured</span>
              </label>

              {formError && <p className="text-xs text-[#B91C1C]">{formError}</p>}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer"
                >
                  Save Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
