import type { BuiltInAppActionId, WebhookRule } from '../types.ts';

export const BUILTIN_APP_ACTIONS: Array<{
  id: BuiltInAppActionId;
  label: string;
  description: string;
}> = [
  { id: 'open_settings', label: 'Open Settings', description: 'Opens Settings, language, and profile controls.' },
  { id: 'manage_files', label: 'Manage Files & Backups', description: 'Opens Settings focused on JSON backup & file tools.' },
  { id: 'export_backup', label: 'Export Full JSON Backup', description: 'Immediately downloads a complete backup file.' },
  { id: 'toggle_theme', label: 'Toggle Light / Dark Theme', description: 'Switches workspace appearance instantly.' },
  { id: 'open_modules', label: 'Open Module Registry', description: 'Opens Manage Modules and custom mode builder.' },
  { id: 'open_doctor', label: 'Switch to Doctor Mode', description: 'Navigates to the prescription generator.' },
  { id: 'open_office', label: 'Switch to Office Mode', description: 'Navigates to emails and tasks.' },
];

export const DEFAULT_ACTION_RULES: Array<
  Omit<WebhookRule, 'id' | 'createdAt' | 'updatedAt'>
> = [
  {
    name: 'Open Settings',
    description: 'Opens workspace language, voice, and letterhead settings.',
    triggers: ['open settings', 'settings', 'سیٹنگز کھولیں', 'الإعدادات', 'abrir configuración', 'ouvrir paramètres'],
    targetType: 'app_action',
    appActionId: 'open_settings',
    enabled: true,
  },
  {
    name: 'Manage Files & Backups',
    description: 'Opens the JSON backup export/import and file management panel.',
    triggers: ['manage files', 'open files', 'backups', 'فائلیں', 'بیک اپ کھولیں', 'إدارة الملفات', 'gestionar archivos'],
    targetType: 'app_action',
    appActionId: 'manage_files',
    enabled: true,
  },
  {
    name: 'Toggle Dark / Light Mode',
    description: 'Switches the interface between light and dark themes.',
    triggers: ['dark mode', 'light mode', 'toggle theme', 'switch theme', 'ڈارک موڈ', 'الوضع الليلي', 'modo oscuro'],
    targetType: 'app_action',
    appActionId: 'toggle_theme',
    enabled: true,
  },
  {
    name: 'Export Backup File',
    description: 'Downloads a full JSON snapshot of your records and custom modules.',
    triggers: ['export backup', 'download backup', 'save backup', 'بیک اپ ڈاؤن لوڈ', 'ایکسپورٹ بیک اپ', 'exportar copia'],
    targetType: 'app_action',
    appActionId: 'export_backup',
    enabled: true,
  },
];

export function matchActionRule(transcript: string, rules: WebhookRule[]): WebhookRule | null {
  const normalized = transcript.trim().toLowerCase();
  if (!normalized) return null;

  let bestRule: WebhookRule | null = null;
  let bestScore = 0;

  for (const rule of rules) {
    if (!rule.enabled) continue;
    for (const rawTrigger of rule.triggers) {
      const trigger = rawTrigger.trim().toLowerCase();
      if (!trigger) continue;
      if (normalized === trigger) {
        return rule;
      }
      if (normalized.includes(trigger) && trigger.length > bestScore) {
        bestRule = rule;
        bestScore = trigger.length;
      }
    }
  }
  return bestRule;
}

export function renderWebhookPayload(
  template: string | undefined,
  context: { transcript: string; language: string; action: string },
): string {
  const defaultBody = {
    source: 'VoxaOS',
    action: context.action,
    transcript: context.transcript,
    language: context.language,
    timestamp: new Date().toISOString(),
  };

  if (!template || !template.trim()) {
    return JSON.stringify(defaultBody);
  }

  return template
    .replaceAll('{{transcript}}', JSON.stringify(context.transcript).slice(1, -1))
    .replaceAll('{{language}}', context.language)
    .replaceAll('{{action}}', context.action)
    .replaceAll('{{timestamp}}', new Date().toISOString());
}

export async function executeWebhookRule(
  rule: WebhookRule,
  context: { transcript: string; language: string },
): Promise<{ ok: boolean; status: number; statusText: string; responsePreview: string }> {
  if (!rule.webhookUrl) {
    throw new Error('This rule does not have a webhook URL configured yet.');
  }

  const method = rule.httpMethod || 'POST';
  const payload =
    method === 'GET'
      ? undefined
      : renderWebhookPayload(rule.payloadTemplate, {
          transcript: context.transcript,
          language: context.language,
          action: rule.name,
        });

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch('/api/webhooks/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: rule.webhookUrl,
        method,
        payload,
        headerName: rule.customHeaderName || '',
        headerValue: rule.customHeaderValue || '',
      }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Webhook request failed (${res.status}).`);
    }
    return {
      ok: Boolean(data.ok),
      status: Number(data.status ?? 0),
      statusText: String(data.statusText ?? ''),
      responsePreview: String(data.responsePreview ?? ''),
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Webhook request timed out.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
