import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Play,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { formatCountdown, parseScheduledVoiceCommand } from '../lib/deviceController.ts';
import type { ScheduledVoiceTaskRecord } from '../types.ts';

interface ScheduledTasksPanelProps {
  tasks: ScheduledVoiceTaskRecord[];
  macrodroidConfigured: boolean;
  onCreateTask: (
    payload: Omit<ScheduledVoiceTaskRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onRunNow: (task: ScheduledVoiceTaskRecord) => Promise<void>;
  onCancelTask: (id: string) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
}

export function ScheduledTasksPanel({
  tasks,
  macrodroidConfigured,
  onCreateTask,
  onRunNow,
  onCancelTask,
  onDeleteTask,
}: ScheduledTasksPanelProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showForm, setShowForm] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const [delayMode, setDelayMode] = useState<'minutes' | 'clock'>('minutes');
  const [delayMinutes, setDelayMinutes] = useState('10');
  const [clockTime, setClockTime] = useState('16:00');
  const [formError, setFormError] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  const pendingTasks = tasks
    .filter((t) => t.status === 'pending')
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  const pastTasks = tasks
    .filter((t) => t.status !== 'pending')
    .sort((a, b) => (b.executedAt || b.updatedAt).localeCompare(a.executedAt || a.updatedAt))
    .slice(0, 10);

  useEffect(() => {
    if (pendingTasks.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [pendingTasks.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCmd = commandInput.trim();
    if (!cleanCmd) {
      setFormError('Enter a command or reminder (for example: "Open Claude and send Hi").');
      return;
    }

    let fullPhrase = '';
    if (delayMode === 'minutes') {
      const mins = Number(delayMinutes);
      if (!Number.isFinite(mins) || mins <= 0 || mins > 10080) {
        setFormError('Enter a valid number of minutes between 1 and 10080.');
        return;
      }
      fullPhrase = `In ${Math.round(mins)} minutes ${cleanCmd}`;
    } else {
      const parts = clockTime.split(':');
      const hh = Number(parts[0]);
      const mm = Number(parts[1] || '0');
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) {
        setFormError('Choose a valid time.');
        return;
      }
      fullPhrase = `At ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${cleanCmd}`;
    }

    const parsed = parseScheduledVoiceCommand(fullPhrase, Date.now());
    if (!parsed) {
      setFormError('Could not parse schedule time. Try another phrase.');
      return;
    }

    setFormError(null);
    await onCreateTask({
      title: parsed.title,
      rawCommand: fullPhrase,
      scheduledFor: parsed.scheduledForIso,
      status: 'pending',
      params: parsed.params,
      fallbackUrl: parsed.fallbackUrl,
    });
    setCommandInput('');
    setShowForm(false);
  };

  const handleRun = async (task: ScheduledVoiceTaskRecord) => {
    setRunningId(task.id);
    try {
      await onRunNow(task);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#0F766E] dark:text-[#5EEAD4]" />
            <span>Scheduled Voice Tasks ({pendingTasks.length} queued)</span>
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#8B97A6] mt-0.5">
            Say &ldquo;At 4:00 PM open Claude and send Hi&rdquo; or &ldquo;In 10 minutes remind me to call Ali&rdquo;.
            {!macrodroidConfigured && ' Add your MacroDroid URL in Settings for automatic phone actions.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-white dark:bg-[#161B22] hover:border-[#0F766E] cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showForm ? 'Close' : 'Schedule Task'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[#CCFBF1] dark:border-[#134E4A] bg-[#F0FDFA] dark:bg-[#0D2624] p-4 space-y-3"
        >
          <div className="grid sm:grid-cols-12 gap-3">
            <label className="sm:col-span-6 space-y-1 block">
              <span className="text-xs font-medium text-[#111827] dark:text-[#F0F3F6]">
                Command or Reminder
              </span>
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder="Open Claude and send Hi"
                className="w-full rounded-lg border border-[#99F6E4] dark:border-[#115E59] bg-white dark:bg-[#161B22] px-3 py-2 text-xs"
              />
            </label>

            <label className="sm:col-span-3 space-y-1 block">
              <span className="text-xs font-medium text-[#111827] dark:text-[#F0F3F6]">
                Trigger Mode
              </span>
              <select
                value={delayMode}
                onChange={(e) => setDelayMode(e.target.value as 'minutes' | 'clock')}
                className="w-full rounded-lg border border-[#99F6E4] dark:border-[#115E59] bg-white dark:bg-[#161B22] px-2.5 py-2 text-xs"
              >
                <option value="minutes">After minutes</option>
                <option value="clock">At exact time</option>
              </select>
            </label>

            <label className="sm:col-span-3 space-y-1 block">
              <span className="text-xs font-medium text-[#111827] dark:text-[#F0F3F6]">
                {delayMode === 'minutes' ? 'Minutes' : 'Time'}
              </span>
              {delayMode === 'minutes' ? (
                <input
                  type="number"
                  min={1}
                  max={10080}
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(e.target.value)}
                  className="w-full rounded-lg border border-[#99F6E4] dark:border-[#115E59] bg-white dark:bg-[#161B22] px-3 py-2 text-xs font-mono tabular-nums"
                />
              ) : (
                <input
                  type="time"
                  value={clockTime}
                  onChange={(e) => setClockTime(e.target.value)}
                  className="w-full rounded-lg border border-[#99F6E4] dark:border-[#115E59] bg-white dark:bg-[#161B22] px-3 py-2 text-xs font-mono tabular-nums"
                />
              )}
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[1, 5, 10, 30].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setDelayMode('minutes');
                    setDelayMinutes(String(m));
                  }}
                  className="px-2 py-1 text-[11px] rounded border border-[#99F6E4] dark:border-[#115E59] bg-white dark:bg-[#161B22] text-[#0F766E] dark:text-[#5EEAD4] cursor-pointer"
                >
                  +{m}m
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer"
            >
              Add to Queue
            </button>
          </div>

          {formError && <p className="text-xs text-[#B91C1C]">{formError}</p>}
        </form>
      )}

      <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
        {pendingTasks.length === 0 && pastTasks.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#64748B]">
            No scheduled voice tasks yet. Speak a timed command above or click &ldquo;Schedule Task&rdquo;.
          </div>
        ) : (
          <>
            {pendingTasks.map((task) => {
              const clockLabel = new Date(task.scheduledFor).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              });
              return (
                <div
                  key={task.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6] truncate">
                        {task.title}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-[#0F766E] dark:text-[#5EEAD4] bg-[#F0FDFA] dark:bg-[#0D2624] border border-[#CCFBF1] dark:border-[#134E4A] px-2 py-0.5 rounded">
                        {formatCountdown(task.scheduledFor, nowMs)}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-[#8B97A6] font-mono truncate">
                      {clockLabel} · action={task.params.action}
                      {task.params.app ? ` · app=${task.params.app}` : ''}
                      {task.params.query ? ` · query=${task.params.query}` : ''}
                      {task.params.button ? ` · button=${task.params.button}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {task.fallbackUrl && (
                      <a
                        href={task.fallbackUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-[#E2E6EC] dark:border-[#2C3542] text-[#0F766E] dark:text-[#5EEAD4]"
                      >
                        <span>Open Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={runningId === task.id}
                      onClick={() => void handleRun(task)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#E2E6EC] dark:border-[#2C3542] hover:border-[#0F766E] cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>{runningId === task.id ? 'Running...' : 'Run Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onCancelTask(task.id)}
                      className="text-xs text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteTask(task.id)}
                      aria-label={`Delete ${task.title}`}
                      className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {pastTasks.map((task) => (
              <div
                key={task.id}
                className="p-3.5 flex items-center justify-between gap-3 bg-[#F9FAFB] dark:bg-[#12161D]/60"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {task.status === 'executed' ? (
                    <CheckCircle2 className="w-4 h-4 text-[#0F766E] dark:text-[#5EEAD4] mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-[#64748B] mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#111827] dark:text-[#F0F3F6] truncate">
                      {task.title}
                      <span className="ml-2 text-[#64748B] capitalize">· {task.status}</span>
                    </p>
                    {task.lastResult && (
                      <p className="text-xs text-[#64748B] truncate">{task.lastResult}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteTask(task.id)}
                  aria-label={`Delete ${task.title}`}
                  className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
