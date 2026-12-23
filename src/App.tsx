/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Blocks,
  LayoutDashboard,
  Menu,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView.tsx';
import { HandsFreeBar } from './components/HandsFreeBar.tsx';
import { ShopkeeperModeView } from './components/ShopkeeperModeView.tsx';
import { DoctorModeView } from './components/DoctorModeView.tsx';
import { OfficeModeView } from './components/OfficeModeView.tsx';
import { FinanceModeView } from './components/FinanceModeView.tsx';
import { RealEstateModeView } from './components/RealEstateModeView.tsx';
import { ActionExecutorView } from './components/ActionExecutorView.tsx';
import { GenericModuleView } from './components/GenericModuleView.tsx';
import { ModulesView } from './components/ModulesView.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { ToastHost } from './components/ToastHost.tsx';
import { ModuleIcon } from './components/ModuleIcon.tsx';
import { emitToast } from './lib/toast.ts';
import {
  aiParseAssistantAction,
  aiProcessCommand,
  type ParsedWebActionResponse,
} from './lib/aiClient.ts';
import {
  AUTO_MALE_VOICE_VALUE,
  setPreferredTtsVoice,
  speakInstantFeedback,
} from './lib/browserSpeech.ts';
import {
  buildDynamicParamsFromLaunchAction,
  buildFallbackLaunchAction,
  describeDeviceParams,
  dispatchMacroDroidDynamic,
  parseDynamicDeviceCommand,
  parseScheduledVoiceCommand,
} from './lib/deviceController.ts';
import {
  buildMacroDroidStarterRules,
  isLockVoiceCommand,
  matchInstantWebAction,
} from './lib/fastRouter.ts';
import { verifyVoicePasscode } from './lib/passcode.ts';
import {
  buildGoogleSearchUrl,
  buildMailtoUrl,
  buildMapsNavigationUrl,
  buildNewsSearchUrl,
  buildSafeHttpUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  buildYouTubeSearchUrl,
} from './lib/shareUtils.ts';
import {
  DEFAULT_ACTION_RULES,
  executeWebhookRule,
  matchActionRule,
} from './lib/webhookClient.ts';
import { storageService } from './storage/storageService.ts';
import { moduleRegistry } from './modules/registry.ts';
import type { CustomModuleEntity } from './modules/types.ts';
import {
  DEFAULT_SETTINGS,
  type ActionLogRecord,
  type AppSection,
  type AssistantLaunchAction,
  type BuiltInAppActionId,
  type ClientLeadRecord,
  type DashboardSummary,
  type DynamicDeviceParams,
  type EmailDraftRecord,
  type FinanceEntryRecord,
  type GenericModuleRecord,
  type GroceryItemRecord,
  type LanguageOption,
  type OfficeTab,
  type PosBillRecord,
  type PrescriptionRecord,
  type PropertyRecord,
  type ScheduledVoiceTaskRecord,
  type TaskRecord,
  type UserSettings,
  type VoiceCommandRecord,
  type WebhookRule,
} from './types.ts';

function makeRxSerial(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RX-${y}${m}${d}-${rand}`;
}

function makeBillSerial(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `INV-${y}${m}${d}-${rand}`;
}

function toSafeLaunchAction(parsed?: ParsedWebActionResponse | null): AssistantLaunchAction | undefined {
  if (!parsed || parsed.actionKind === 'none') return undefined;
  const correctedCommand = parsed.correctedCommand?.trim() || undefined;
  switch (parsed.actionKind) {
    case 'google_search':
      if (!parsed.query?.trim()) return undefined;
      return {
        kind: 'google_search',
        label: parsed.label || 'Search Google',
        url: buildGoogleSearchUrl(parsed.query),
        summary: `Google: ${parsed.query}`,
        correctedCommand,
      };
    case 'youtube_search':
      if (!parsed.query?.trim()) return undefined;
      return {
        kind: 'youtube_search',
        label: parsed.label || 'Search YouTube',
        url: buildYouTubeSearchUrl(parsed.query),
        summary: `YouTube: ${parsed.query}`,
        correctedCommand,
      };
    case 'maps_navigation':
      if (!parsed.query?.trim()) return undefined;
      return {
        kind: 'maps_navigation',
        label: parsed.label || 'Start Maps Navigation',
        url: buildMapsNavigationUrl(parsed.query),
        summary: `Directions to: ${parsed.query}`,
        correctedCommand,
      };
    case 'news_search':
      return {
        kind: 'news_search',
        label: parsed.label || 'Open News',
        url: buildNewsSearchUrl(parsed.query || ''),
        summary: parsed.query?.trim() ? `News: ${parsed.query}` : 'Top headlines on Google News',
        correctedCommand,
      };
    case 'open_website': {
      const safe = buildSafeHttpUrl(parsed.url || parsed.query || '');
      if (!safe) return undefined;
      return {
        kind: 'open_website',
        label: parsed.label || 'Open Website',
        url: safe,
        summary: safe,
        correctedCommand,
      };
    }
    case 'whatsapp_chat':
      return {
        kind: 'whatsapp_chat',
        label: parsed.label || 'Open WhatsApp',
        url: buildWhatsAppUrl(parsed.message || parsed.query || '', parsed.phone),
        summary: parsed.phone
          ? `WhatsApp ${parsed.phone}: ${parsed.message || parsed.query || ''}`
          : `WhatsApp message: ${parsed.message || parsed.query || ''}`,
        correctedCommand,
      };
    case 'phone_call':
      if (!parsed.phone?.trim()) return undefined;
      return {
        kind: 'phone_call',
        label: parsed.label || 'Dial Number',
        url: buildTelUrl(parsed.phone),
        summary: `Call ${parsed.phone}`,
        correctedCommand,
      };
    case 'email':
      return {
        kind: 'email',
        label: parsed.label || 'Compose Email',
        url: buildMailtoUrl('', parsed.query || '', parsed.message || ''),
        summary: parsed.query || 'Compose email',
        correctedCommand,
      };
    default:
      return undefined;
  }
}

export default function App() {
  const [isDark, setIsDark] = useState(() => {
    try {
      return localStorage.getItem('voxaos-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [section, setSection] = useState<AppSection>('dashboard');
  const [officeTab, setOfficeTab] = useState<OfficeTab>('emails');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFocusFiles, setSettingsFocusFiles] = useState(false);
  const [voiceUnlocked, setVoiceUnlocked] = useState(false);
  const [awaitingVoicePin, setAwaitingVoicePin] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const pendingSensitiveRef = useRef<(() => Promise<{ ok: boolean; message: string }>) | null>(null);

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [language, setLanguage] = useState<LanguageOption>('auto');
  const [commands, setCommands] = useState<VoiceCommandRecord[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [emails, setEmails] = useState<EmailDraftRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [moduleRecords, setModuleRecords] = useState<GenericModuleRecord[]>([]);
  const [customModules, setCustomModules] = useState<CustomModuleEntity[]>([]);
  const [webhookRules, setWebhookRules] = useState<WebhookRule[]>([]);
  const [actionLogs, setActionLogs] = useState<ActionLogRecord[]>([]);
  const [posBills, setPosBills] = useState<PosBillRecord[]>([]);
  const [financeEntries, setFinanceEntries] = useState<FinanceEntryRecord[]>([]);
  const [groceryItems, setGroceryItems] = useState<GroceryItemRecord[]>([]);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [clientLeads, setClientLeads] = useState<ClientLeadRecord[]>([]);
  const [scheduledTasks, setScheduledTasks] = useState<ScheduledVoiceTaskRecord[]>([]);
  const [scheduledAlert, setScheduledAlert] = useState<{
    title: string;
    message: string;
    fallbackUrl?: string;
  } | null>(null);
  const [lastExecution, setLastExecution] = useState<{
    command: VoiceCommandRecord;
    linkedLabel?: string;
    launchAction?: AssistantLaunchAction;
  } | null>(null);
  const firingTaskIdsRef = useRef<Set<string>>(new Set());
  const [enabledModuleIds, setEnabledModuleIds] = useState<string[]>([
    'shopkeeper',
    'doctor',
    'lawyer',
    'student',
    'office',
    'finance',
    'realestate',
    'actions',
  ]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('voxaos-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage failures
    }
  }, [isDark]);

  useEffect(() => {
    setPreferredTtsVoice(settings.preferredTtsVoice || AUTO_MALE_VOICE_VALUE);
  }, [settings.preferredTtsVoice]);

  const hydrateFromStorage = useCallback(async () => {
    const [
      loadedSettings,
      loadedCommands,
      loadedRx,
      loadedEmails,
      loadedTasks,
      loadedModuleRecords,
      loadedCustomModules,
      loadedWebhooks,
      loadedActionLogs,
      loadedPosBills,
      loadedFinance,
      loadedGroceries,
      loadedProperties,
      loadedLeads,
      loadedScheduledTasks,
      loadedEnabledIds,
      rulesSeeded,
      hubSeeded,
    ] = await Promise.all([
      storageService.getSettings<UserSettings>(DEFAULT_SETTINGS),
      storageService.list<VoiceCommandRecord>('commands'),
      storageService.list<PrescriptionRecord>('prescriptions'),
      storageService.list<EmailDraftRecord>('emails'),
      storageService.list<TaskRecord>('tasks'),
      storageService.list<GenericModuleRecord>('module_records'),
      storageService.list<CustomModuleEntity>('custom_modules'),
      storageService.list<WebhookRule>('webhooks'),
      storageService.list<ActionLogRecord>('action_logs'),
      storageService.list<PosBillRecord>('pos_bills'),
      storageService.list<FinanceEntryRecord>('finance_entries'),
      storageService.list<GroceryItemRecord>('grocery_items'),
      storageService.list<PropertyRecord>('properties'),
      storageService.list<ClientLeadRecord>('client_leads'),
      storageService.list<ScheduledVoiceTaskRecord>('scheduled_tasks'),
      storageService.getEnabledModuleIds(),
      storageService.adapter.getKV<boolean>('rules_seeded_v1', false),
      storageService.adapter.getKV<boolean>('profession_hub_seeded_v1', false),
    ]);

    let finalRules = loadedWebhooks;
    if (!rulesSeeded) {
      if (loadedWebhooks.length === 0) {
        for (const seed of DEFAULT_ACTION_RULES) {
          await storageService.create<WebhookRule>('webhooks', seed);
        }
        finalRules = await storageService.list<WebhookRule>('webhooks');
      }
      await storageService.adapter.setKV('rules_seeded_v1', true);
    }

    let finalEnabledIds = loadedEnabledIds;
    if (!hubSeeded) {
      const hubIds = moduleRegistry.getProfessionHub().map((m) => m.id);
      finalEnabledIds = Array.from(new Set([...loadedEnabledIds, ...hubIds]));
      await storageService.saveEnabledModuleIds(finalEnabledIds);
      await storageService.adapter.setKV('profession_hub_seeded_v1', true);
    }

    const mergedSettings = { ...DEFAULT_SETTINGS, ...loadedSettings };
    setSettings(mergedSettings);
    setLanguage(mergedSettings.defaultLanguage || 'auto');
    setCommands(loadedCommands);
    setPrescriptions(loadedRx);
    setEmails(loadedEmails);
    setTasks(loadedTasks);
    setModuleRecords(loadedModuleRecords);
    setCustomModules(loadedCustomModules);
    setWebhookRules(finalRules);
    setActionLogs(loadedActionLogs);
    setPosBills(loadedPosBills);
    setFinanceEntries(loadedFinance);
    setGroceryItems(loadedGroceries);
    setProperties(loadedProperties);
    setClientLeads(loadedLeads);
    setScheduledTasks(loadedScheduledTasks);
    setEnabledModuleIds(finalEnabledIds);
  }, []);

  useEffect(() => {
    void hydrateFromStorage();
  }, [hydrateFromStorage]);

  const professionModules = useMemo(() => moduleRegistry.getProfessionHub(), []);
  const allModules = useMemo(() => moduleRegistry.getAll(customModules), [customModules]);
  const enabledModules = useMemo(
    () => moduleRegistry.getEnabled(customModules, enabledModuleIds),
    [customModules, enabledModuleIds],
  );

  const summary: DashboardSummary = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todaySales = posBills
      .filter((b) => (b.createdAt || '').slice(0, 10) === todayStr)
      .reduce((s, b) => s + (b.total || 0), 0);
    return {
      stats: {
        voiceCommands: commands.length,
        prescriptions: prescriptions.length,
        emailDrafts: emails.length,
        openTasks: tasks.filter((t) => t.status !== 'done').length,
        moduleRecords: moduleRecords.length,
        activeActions: webhookRules.filter((r) => r.enabled).length,
        posBills: posBills.length,
        todaySales,
        financeEntries: financeEntries.length,
        properties: properties.length,
      },
      recentCommands: commands.slice(0, 50),
      recentPrescriptions: prescriptions.slice(0, 5),
      recentEmails: emails.slice(0, 5),
      recentTasks: tasks.slice(0, 6),
    };
  }, [commands, prescriptions, emails, tasks, moduleRecords, webhookRules, posBills, financeEntries, properties]);

  const handleNavigate = (
    next: AppSection,
    options?: { officeTab?: OfficeTab; entityId?: string },
  ) => {
    setSection(next);
    if (options?.officeTab) setOfficeTab(options.officeTab);
    setSelectedEntityId(options?.entityId ?? null);
    setMobileMenuOpen(false);
  };

  const handleSaveSettings = async (next: UserSettings) => {
    await storageService.saveSettings(next);
    setSettings(next);
    setLanguage(next.defaultLanguage || 'auto');
    if (!next.voicePasscodeHash) {
      setVoiceUnlocked(false);
      setAwaitingVoicePin(false);
      pendingSensitiveRef.current = null;
    }
  };

  const handleInstallMacroDroidRules = async (webhookUrl: string): Promise<number> => {
    const cleanUrl = webhookUrl.trim();
    if (!cleanUrl) return 0;
    const starterRules = buildMacroDroidStarterRules(cleanUrl);
    const existingNames = new Set(webhookRules.map((r) => r.name.toLowerCase()));
    let added = 0;
    for (const rule of starterRules) {
      if (existingNames.has(rule.name.toLowerCase())) continue;
      await storageService.create<WebhookRule>('webhooks', rule);
      added += 1;
    }
    setWebhookRules(await storageService.list<WebhookRule>('webhooks'));
    return added;
  };

  const handleToggleModule = async (moduleId: string, enabled: boolean) => {
    const next = enabled
      ? Array.from(new Set([...enabledModuleIds, moduleId]))
      : enabledModuleIds.filter((id) => id !== moduleId);
    await storageService.saveEnabledModuleIds(next);
    setEnabledModuleIds(next);
    if (!enabled && section === moduleId) {
      setSection('dashboard');
    }
  };

  const handleCreateCustomModule = async (
    payload: Omit<CustomModuleEntity, 'id' | 'createdAt' | 'updatedAt'>,
  ) => {
    await storageService.create<CustomModuleEntity>('custom_modules', payload);
    const nextEnabled = Array.from(new Set([...enabledModuleIds, payload.moduleId]));
    await storageService.saveEnabledModuleIds(nextEnabled);
    await hydrateFromStorage();
    setSection(payload.moduleId);
  };

  const handleDeleteCustomModule = async (entityId: string) => {
    const entity = customModules.find((c) => c.id === entityId);
    await storageService.remove('custom_modules', entityId);
    if (entity && section === entity.moduleId) setSection('modules');
    await hydrateFromStorage();
  };

  const handleSavePrescription = async (
    payload: Omit<PrescriptionRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => {
    let saved: PrescriptionRecord;
    if (payload.id) {
      const updated = await storageService.update<PrescriptionRecord>(
        'prescriptions',
        payload.id,
        payload,
      );
      saved = updated ?? (await storageService.create<PrescriptionRecord>('prescriptions', payload));
    } else {
      saved = await storageService.create<PrescriptionRecord>('prescriptions', {
        ...payload,
        rxNumber: payload.rxNumber || makeRxSerial(),
      });
    }
    setPrescriptions(await storageService.list<PrescriptionRecord>('prescriptions'));
    return saved;
  };

  const handleDeletePrescription = async (id: string) => {
    await storageService.remove('prescriptions', id);
    setPrescriptions(await storageService.list<PrescriptionRecord>('prescriptions'));
  };

  const handleSaveEmail = async (
    payload: Omit<EmailDraftRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => {
    let saved: EmailDraftRecord;
    if (payload.id) {
      const updated = await storageService.update<EmailDraftRecord>('emails', payload.id, payload);
      saved = updated ?? (await storageService.create<EmailDraftRecord>('emails', payload));
    } else {
      saved = await storageService.create<EmailDraftRecord>('emails', payload);
    }
    setEmails(await storageService.list<EmailDraftRecord>('emails'));
    return saved;
  };

  const handleDeleteEmail = async (id: string) => {
    await storageService.remove('emails', id);
    setEmails(await storageService.list<EmailDraftRecord>('emails'));
  };

  const handleCreateTask = async (payload: Omit<TaskRecord, 'id' | 'createdAt' | 'updatedAt'>) => {
    const saved = await storageService.create<TaskRecord>('tasks', payload);
    setTasks(await storageService.list<TaskRecord>('tasks'));
    return saved;
  };

  const handleUpdateTask = async (id: string, patch: Partial<TaskRecord>) => {
    await storageService.update<TaskRecord>('tasks', id, patch);
    setTasks(await storageService.list<TaskRecord>('tasks'));
  };

  const handleDeleteTask = async (id: string) => {
    await storageService.remove('tasks', id);
    setTasks(await storageService.list<TaskRecord>('tasks'));
  };

  const handleSaveModuleRecord = async (
    payload: Omit<GenericModuleRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => {
    let saved: GenericModuleRecord;
    if (payload.id) {
      const updated = await storageService.update<GenericModuleRecord>(
        'module_records',
        payload.id,
        payload,
      );
      saved = updated ?? (await storageService.create<GenericModuleRecord>('module_records', payload));
    } else {
      saved = await storageService.create<GenericModuleRecord>('module_records', payload);
    }
    setModuleRecords(await storageService.list<GenericModuleRecord>('module_records'));
    return saved;
  };

  const handleDeleteModuleRecord = async (id: string) => {
    await storageService.remove('module_records', id);
    setModuleRecords(await storageService.list<GenericModuleRecord>('module_records'));
  };

  const handleDeleteCommand = async (id: string) => {
    await storageService.remove('commands', id);
    setCommands(await storageService.list<VoiceCommandRecord>('commands'));
  };

  const triggerBackupDownload = async () => {
    const backup = await storageService.exportBackup(settings);
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voxaos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const executeAppAction = async (actionId: BuiltInAppActionId): Promise<string> => {
    switch (actionId) {
      case 'open_settings':
        setSettingsFocusFiles(false);
        setSettingsOpen(true);
        return 'Opened Settings, language, and profile controls.';
      case 'manage_files':
        setSettingsFocusFiles(true);
        setSettingsOpen(true);
        return 'Opened Storage & JSON Backup panel.';
      case 'export_backup':
        await triggerBackupDownload();
        return 'Downloaded full JSON backup snapshot.';
      case 'toggle_theme': {
        const nextDark = !isDark;
        setIsDark(nextDark);
        return nextDark ? 'Switched to dark mode.' : 'Switched to light mode.';
      }
      case 'open_modules':
        handleNavigate('modules');
        return 'Opened Module Registry.';
      case 'open_doctor':
        handleNavigate('doctor');
        return 'Switched to Doctor Mode.';
      case 'open_office':
        handleNavigate('office');
        return 'Switched to Office Mode.';
      default:
        return 'Executed app action.';
    }
  };

  const executeMatchedRule = async (
    rule: WebhookRule,
    spokenText: string,
  ): Promise<{ ok: boolean; message: string }> => {
    const activeLang = language === 'auto' ? 'en' : language;
    if (rule.targetType === 'app_action' && rule.appActionId) {
      const message = await executeAppAction(rule.appActionId);
      await storageService.create<ActionLogRecord>('action_logs', {
        ruleId: rule.id,
        ruleName: rule.name,
        targetType: 'app_action',
        spokenText,
        language: activeLang,
        status: 'success',
        responsePreview: message,
      });
      setActionLogs(await storageService.list<ActionLogRecord>('action_logs'));
      return { ok: true, message };
    }

    try {
      const result = await executeWebhookRule(rule, {
        transcript: spokenText,
        language: activeLang,
      });
      const message = result.ok
        ? `Webhook "${rule.name}" ran (HTTP ${result.status}).`
        : `Webhook "${rule.name}" returned HTTP ${result.status}.`;
      await storageService.create<ActionLogRecord>('action_logs', {
        ruleId: rule.id,
        ruleName: rule.name,
        targetType: 'webhook',
        spokenText,
        language: activeLang,
        status: result.ok ? 'success' : 'error',
        httpStatus: result.status,
        responsePreview: result.responsePreview || result.statusText,
      });
      setActionLogs(await storageService.list<ActionLogRecord>('action_logs'));
      return { ok: result.ok, message };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Webhook failed.';
      await storageService.create<ActionLogRecord>('action_logs', {
        ruleId: rule.id,
        ruleName: rule.name,
        targetType: 'webhook',
        spokenText,
        language: activeLang,
        status: 'error',
        responsePreview: errMsg,
      });
      setActionLogs(await storageService.list<ActionLogRecord>('action_logs'));
      return { ok: false, message: errMsg };
    }
  };

  const handleSaveRule = async (
    payload: Omit<WebhookRule, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => {
    if (payload.id) {
      await storageService.update<WebhookRule>('webhooks', payload.id, payload);
    } else {
      await storageService.create<WebhookRule>('webhooks', payload);
    }
    setWebhookRules(await storageService.list<WebhookRule>('webhooks'));
  };

  const handleDeleteRule = async (id: string) => {
    await storageService.remove('webhooks', id);
    setWebhookRules(await storageService.list<WebhookRule>('webhooks'));
  };

  const handleClearActionLogs = async () => {
    const allLogs = await storageService.list<ActionLogRecord>('action_logs');
    await Promise.all(allLogs.map((item) => storageService.remove('action_logs', item.id)));
    setActionLogs([]);
  };

  const handleSavePosBill = async (
    payload: Omit<PosBillRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => {
    let saved: PosBillRecord;
    if (payload.id) {
      const updated = await storageService.update<PosBillRecord>('pos_bills', payload.id, payload);
      saved = updated ?? (await storageService.create<PosBillRecord>('pos_bills', payload));
    } else {
      saved = await storageService.create<PosBillRecord>('pos_bills', {
        ...payload,
        billNumber: payload.billNumber || makeBillSerial(),
      });
    }
    setPosBills(await storageService.list<PosBillRecord>('pos_bills'));
    return saved;
  };

  const handleDeletePosBill = async (id: string) => {
    await storageService.remove('pos_bills', id);
    setPosBills(await storageService.list<PosBillRecord>('pos_bills'));
  };

  const handleCreateFinanceEntry = async (
    payload: Omit<FinanceEntryRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ) => {
    const saved = await storageService.create<FinanceEntryRecord>('finance_entries', payload);
    setFinanceEntries(await storageService.list<FinanceEntryRecord>('finance_entries'));
    return saved;
  };

  const handleDeleteFinanceEntry = async (id: string) => {
    await storageService.remove('finance_entries', id);
    setFinanceEntries(await storageService.list<FinanceEntryRecord>('finance_entries'));
  };

  const handleCreateGrocery = async (
    payload: Omit<GroceryItemRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ) => {
    const saved = await storageService.create<GroceryItemRecord>('grocery_items', payload);
    setGroceryItems(await storageService.list<GroceryItemRecord>('grocery_items'));
    return saved;
  };

  const handleUpdateGrocery = async (id: string, patch: Partial<GroceryItemRecord>) => {
    await storageService.update<GroceryItemRecord>('grocery_items', id, patch);
    setGroceryItems(await storageService.list<GroceryItemRecord>('grocery_items'));
  };

  const handleDeleteGrocery = async (id: string) => {
    await storageService.remove('grocery_items', id);
    setGroceryItems(await storageService.list<GroceryItemRecord>('grocery_items'));
  };

  const handleSaveProperty = async (
    payload: Omit<PropertyRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => {
    let saved: PropertyRecord;
    if (payload.id) {
      const updated = await storageService.update<PropertyRecord>('properties', payload.id, payload);
      saved = updated ?? (await storageService.create<PropertyRecord>('properties', payload));
    } else {
      saved = await storageService.create<PropertyRecord>('properties', payload);
    }
    setProperties(await storageService.list<PropertyRecord>('properties'));
    return saved;
  };

  const handleDeleteProperty = async (id: string) => {
    await storageService.remove('properties', id);
    setProperties(await storageService.list<PropertyRecord>('properties'));
  };

  const handleSaveLead = async (
    payload: Omit<ClientLeadRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => {
    let saved: ClientLeadRecord;
    if (payload.id) {
      const updated = await storageService.update<ClientLeadRecord>('client_leads', payload.id, payload);
      saved = updated ?? (await storageService.create<ClientLeadRecord>('client_leads', payload));
    } else {
      saved = await storageService.create<ClientLeadRecord>('client_leads', payload);
    }
    setClientLeads(await storageService.list<ClientLeadRecord>('client_leads'));
    return saved;
  };

  const handleDeleteLead = async (id: string) => {
    await storageService.remove('client_leads', id);
    setClientLeads(await storageService.list<ClientLeadRecord>('client_leads'));
  };

  const handleToggleHandsFree = async () => {
    const next = { ...settings, handsFreeMode: !settings.handsFreeMode };
    await storageService.saveSettings(next);
    setSettings(next);
  };

  const requiresPinForRule = (rule: WebhookRule): boolean => {
    if (!settings.voicePasscodeHash || voiceUnlocked) return false;
    if (rule.sensitive) return true;
    return (
      rule.targetType === 'app_action' &&
      Boolean(rule.appActionId) &&
      (rule.appActionId === 'export_backup' ||
        rule.appActionId === 'open_settings' ||
        rule.appActionId === 'manage_files')
    );
  };

  const handleSubmitVoicePin = async (
    spokenPin: string,
  ): Promise<{ ok: boolean; reply: string }> => {
    const ok = await verifyVoicePasscode(spokenPin, settings.voicePasscodeHash);
    if (!ok) {
      setAwaitingVoicePin(false);
      pendingSensitiveRef.current = null;
      return { ok: false, reply: 'Incorrect voice passcode. Action cancelled.' };
    }
    setVoiceUnlocked(true);
    setAwaitingVoicePin(false);
    const pending = pendingSensitiveRef.current;
    pendingSensitiveRef.current = null;
    if (pending) {
      const outcome = await pending();
      return { ok: outcome.ok, reply: `Unlocked. ${outcome.message}` };
    }
    return { ok: true, reply: 'Voice session unlocked.' };
  };

  const executeDynamicParams = useCallback(
    async (
      params: DynamicDeviceParams,
      spokenText: string,
      fallbackOverride?: AssistantLaunchAction,
    ): Promise<{ ok: boolean; message: string; launchAction: AssistantLaunchAction }> => {
      const summary = describeDeviceParams(params);
      const fallback = fallbackOverride ?? buildFallbackLaunchAction(params);
      const enrichedParams: DynamicDeviceParams = {
        ...params,
        targetUrl: params.targetUrl || fallback?.url || undefined,
      };
      const baseAction: AssistantLaunchAction = fallback ?? {
        kind: 'device_action',
        label: 'MacroDroid Action',
        url: '',
        summary,
        dynamicParams: enrichedParams,
      };

      const webhookUrl = (settings.macrodroidWebhookUrl || '').trim();
      if (!webhookUrl) {
        return {
          ok: true,
          message: fallback
            ? `${summary}. Tap "${fallback.label}" above, or save your MacroDroid URL in Settings for automatic phone control.`
            : `${summary}. Save your MacroDroid Webhook URL in Settings to dispatch this automatically.`,
          launchAction: {
            ...baseAction,
            dynamicParams: enrichedParams,
            webhookDispatched: false,
            webhookStatus: 'MacroDroid URL not set',
          },
        };
      }

      try {
        const res = await dispatchMacroDroidDynamic(webhookUrl, enrichedParams, 'GET');
        await storageService.create<ActionLogRecord>('action_logs', {
          ruleId: 'macrodroid-dynamic',
          ruleName: `Dynamic: ${enrichedParams.action}${enrichedParams.app ? ` (${enrichedParams.app})` : ''}`,
          targetType: 'webhook',
          spokenText,
          language: language === 'auto' ? 'en' : language,
          status: res.ok ? 'success' : 'error',
          httpStatus: res.status || undefined,
          triggeredUrl: res.dispatchedUrl,
          deliveryMode: res.deliveryMode,
          responsePreview:
            res.responsePreview ||
            (res.deliveryMode === 'no-cors'
              ? 'Sent via browser GET (no-cors)'
              : `${enrichedParams.action} → HTTP ${res.status}`),
        });
        setActionLogs(await storageService.list<ActionLogRecord>('action_logs'));
        const statusLabel =
          res.deliveryMode === 'no-cors' ? 'Sent (no-cors)' : `HTTP ${res.status}`;
        if (res.ok) {
          emitToast(`Sent to MacroDroid (${statusLabel}): ${res.dispatchedUrl}`, 'success');
        } else {
          emitToast(`MacroDroid returned ${statusLabel}: ${res.dispatchedUrl}`, 'error');
        }
        return {
          ok: res.ok,
          message: res.ok
            ? `Sent to MacroDroid (${statusLabel}): ${summary}`
            : `MacroDroid returned ${statusLabel} for: ${summary}`,
          launchAction: {
            ...baseAction,
            dynamicParams: enrichedParams,
            webhookDispatched: true,
            webhookStatus: statusLabel,
          },
        };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'MacroDroid webhook failed.';
        await storageService.create<ActionLogRecord>('action_logs', {
          ruleId: 'macrodroid-dynamic',
          ruleName: `Dynamic: ${enrichedParams.action}`,
          targetType: 'webhook',
          spokenText,
          language: language === 'auto' ? 'en' : language,
          status: 'error',
          triggeredUrl: webhookUrl,
          responsePreview: errMsg,
        });
        setActionLogs(await storageService.list<ActionLogRecord>('action_logs'));
        emitToast(errMsg, 'error');
        return {
          ok: false,
          message: fallback
            ? `${errMsg} Use "${fallback.label}" above as fallback.`
            : errMsg,
          launchAction: {
            ...baseAction,
            dynamicParams: enrichedParams,
            webhookDispatched: false,
            webhookStatus: 'Failed',
          },
        };
      }
    },
    [language, settings.macrodroidWebhookUrl],
  );

  const handleCreateScheduledTask = useCallback(
    async (payload: Omit<ScheduledVoiceTaskRecord, 'id' | 'createdAt' | 'updatedAt'>) => {
      await storageService.create<ScheduledVoiceTaskRecord>('scheduled_tasks', payload);
      setScheduledTasks(await storageService.list<ScheduledVoiceTaskRecord>('scheduled_tasks'));
    },
    [],
  );

  const handleCancelScheduledTask = useCallback(async (id: string) => {
    await storageService.update<ScheduledVoiceTaskRecord>('scheduled_tasks', id, {
      status: 'cancelled',
      lastResult: 'Cancelled by user',
    });
    setScheduledTasks(await storageService.list<ScheduledVoiceTaskRecord>('scheduled_tasks'));
  }, []);

  const handleDeleteScheduledTask = useCallback(async (id: string) => {
    await storageService.remove('scheduled_tasks', id);
    setScheduledTasks(await storageService.list<ScheduledVoiceTaskRecord>('scheduled_tasks'));
  }, []);

  const handleFireScheduledTask = useCallback(
    async (task: ScheduledVoiceTaskRecord) => {
      if (firingTaskIdsRef.current.has(task.id)) return;
      firingTaskIdsRef.current.add(task.id);
      try {
        let message = '';
        let ok = true;
        if (task.params.action === 'reminder') {
          message = `Reminder: ${task.params.query || task.title}`;
        } else {
          const outcome = await executeDynamicParams(task.params, task.rawCommand);
          ok = outcome.ok;
          message = outcome.message;
        }
        await storageService.update<ScheduledVoiceTaskRecord>('scheduled_tasks', task.id, {
          status: ok ? 'executed' : 'failed',
          executedAt: new Date().toISOString(),
          lastResult: message,
        });
        setScheduledTasks(await storageService.list<ScheduledVoiceTaskRecord>('scheduled_tasks'));
        setScheduledAlert({
          title: task.title,
          message,
          fallbackUrl: task.fallbackUrl,
        });
        speakInstantFeedback(
          task.params.action === 'reminder'
            ? `Reminder: ${task.params.query || task.title}`
            : `Scheduled task running: ${task.title}`,
          'en',
        );
      } finally {
        firingTaskIdsRef.current.delete(task.id);
      }
    },
    [executeDynamicParams],
  );

  useEffect(() => {
    const hasPending = scheduledTasks.some((t) => t.status === 'pending');
    if (!hasPending) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      for (const task of scheduledTasks) {
        if (
          task.status === 'pending' &&
          !firingTaskIdsRef.current.has(task.id) &&
          now >= new Date(task.scheduledFor).getTime()
        ) {
          void handleFireScheduledTask(task);
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [handleFireScheduledTask, scheduledTasks]);

  const handleExecuteActionTranscript = async (
    transcript: string,
  ): Promise<{ message: string; ok: boolean; launchAction?: AssistantLaunchAction }> => {
    if (isLockVoiceCommand(transcript)) {
      setVoiceUnlocked(false);
      setAwaitingVoicePin(false);
      pendingSensitiveRef.current = null;
      return { ok: true, message: 'Voice session locked.' };
    }

    const scheduled = parseScheduledVoiceCommand(transcript);
    if (scheduled) {
      await handleCreateScheduledTask({
        title: scheduled.title,
        rawCommand: transcript,
        scheduledFor: scheduled.scheduledForIso,
        status: 'pending',
        params: scheduled.params,
        fallbackUrl: scheduled.fallbackUrl,
      });
      const whenLabel = new Date(scheduled.scheduledForIso).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
      return {
        ok: true,
        message: `Scheduled "${scheduled.title}" for ${whenLabel}.`,
      };
    }

    const matched = matchActionRule(transcript, webhookRules);
    if (matched) {
      if (requiresPinForRule(matched)) {
        pendingSensitiveRef.current = () => executeMatchedRule(matched, transcript);
        setAwaitingVoicePin(true);
        return {
          ok: false,
          message: `Say your secret voice passcode to run "${matched.name}".`,
        };
      }
      return executeMatchedRule(matched, transcript);
    }

    try {
      const { action } = await aiParseAssistantAction(transcript, language);
      const launchAction = toSafeLaunchAction(action);
      if (launchAction) {
        if ((settings.macrodroidWebhookUrl || '').trim()) {
          const out = await executeDynamicParams(
            buildDynamicParamsFromLaunchAction(launchAction),
            transcript,
            launchAction,
          );
          return {
            ok: out.ok,
            message: action.assistantReply || out.message,
            launchAction: out.launchAction,
          };
        }
        return {
          ok: true,
          message: action.assistantReply || `Ready to open: ${launchAction.summary}`,
          launchAction,
        };
      }
      const fallbackDynamic = parseDynamicDeviceCommand(transcript);
      if (fallbackDynamic) {
        if (settings.voicePasscodeHash && !voiceUnlocked && fallbackDynamic.sensitive) {
          pendingSensitiveRef.current = async () => {
            const out = await executeDynamicParams(fallbackDynamic, transcript);
            return { ok: out.ok, message: out.message };
          };
          setAwaitingVoicePin(true);
          return {
            ok: false,
            message: `Say your secret voice passcode to run "${describeDeviceParams(fallbackDynamic)}".`,
          };
        }
        return executeDynamicParams(fallbackDynamic, transcript);
      }
      const fallbackInstant = matchInstantWebAction(transcript);
      if (fallbackInstant) {
        return executeDynamicParams(
          buildDynamicParamsFromLaunchAction(fallbackInstant),
          transcript,
          fallbackInstant,
        );
      }
      return {
        ok: false,
        message:
          action.assistantReply ||
          'No matching action found. Try "Open YouTube and play...", "Open Claude and send Hi", or "At 4:00 PM open Claude and send Hi".',
      };
    } catch (err) {
      const fallbackDynamic = parseDynamicDeviceCommand(transcript);
      if (fallbackDynamic) {
        if (settings.voicePasscodeHash && !voiceUnlocked && fallbackDynamic.sensitive) {
          pendingSensitiveRef.current = async () => {
            const out = await executeDynamicParams(fallbackDynamic, transcript);
            return { ok: out.ok, message: out.message };
          };
          setAwaitingVoicePin(true);
          return {
            ok: false,
            message: `Say your secret voice passcode to run "${describeDeviceParams(fallbackDynamic)}".`,
          };
        }
        return executeDynamicParams(fallbackDynamic, transcript);
      }
      const fallbackInstant = matchInstantWebAction(transcript);
      if (fallbackInstant) {
        return executeDynamicParams(
          buildDynamicParamsFromLaunchAction(fallbackInstant),
          transcript,
          fallbackInstant,
        );
      }
      throw err;
    }
  };

  const handleTestWebhookRule = async (
    rule: WebhookRule,
  ): Promise<{ message: string; ok: boolean }> => {
    return executeMatchedRule(rule, `Test trigger: ${rule.triggers[0] || rule.name}`);
  };

  const handleProcessUniversalCommand = async (
    transcript: string,
    preferredModuleId: string = 'auto',
    options?: { skipAutoSpeak?: boolean },
  ): Promise<{
    command: VoiceCommandRecord;
    linkedLabel?: string;
    launchAction?: AssistantLaunchAction;
    createdEmail?: EmailDraftRecord | null;
    createdTask?: TaskRecord | null;
    assistantReply: string;
  }> => {
    if (isLockVoiceCommand(transcript)) {
      setVoiceUnlocked(false);
      setAwaitingVoicePin(false);
      pendingSensitiveRef.current = null;
      const reply = 'Voice session locked.';
      const command = await storageService.create<VoiceCommandRecord>('commands', {
        transcript,
        detectedLanguage: language === 'auto' ? 'en' : language,
        detectedLanguageName: 'Security',
        mode: 'actions',
        intent: 'app_action',
        assistantReply: reply,
        linkedEntityType: null,
        linkedEntityId: null,
      });
      setCommands(await storageService.list<VoiceCommandRecord>('commands'));
      if (settings.handsFreeMode && !options?.skipAutoSpeak) {
        speakInstantFeedback(reply, 'en');
      }
      const lockOutcome = { command, assistantReply: reply };
      setLastExecution(lockOutcome);
      return lockOutcome;
    }

    if (
      (preferredModuleId === 'auto' || preferredModuleId === 'actions') &&
      enabledModuleIds.includes('actions')
    ) {
      const scheduled = parseScheduledVoiceCommand(transcript);
      if (scheduled) {
        await handleCreateScheduledTask({
          title: scheduled.title,
          rawCommand: transcript,
          scheduledFor: scheduled.scheduledForIso,
          status: 'pending',
          params: scheduled.params,
          fallbackUrl: scheduled.fallbackUrl,
        });
        const whenLabel = new Date(scheduled.scheduledForIso).toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        });
        const reply = `Scheduled "${scheduled.title}" for ${whenLabel}.`;
        const command = await storageService.create<VoiceCommandRecord>('commands', {
          transcript,
          detectedLanguage: language === 'auto' ? 'en' : language,
          detectedLanguageName: 'Scheduler',
          mode: 'actions',
          intent: 'scheduled_task',
          assistantReply: reply,
          linkedEntityType: 'action_rule',
          linkedEntityId: 'actions',
        });
        setCommands(await storageService.list<VoiceCommandRecord>('commands'));
        if (settings.handsFreeMode && !options?.skipAutoSpeak) {
          speakInstantFeedback(reply, 'en');
        }
        const schedOutcome = { command, linkedLabel: 'View Schedule', assistantReply: reply };
        setLastExecution(schedOutcome);
        return schedOutcome;
      }

      const matchedRule = matchActionRule(transcript, webhookRules);
      if (matchedRule) {
        if (requiresPinForRule(matchedRule)) {
          pendingSensitiveRef.current = () => executeMatchedRule(matchedRule, transcript);
          setAwaitingVoicePin(true);
          const reply = `Please say your secret voice passcode to run "${matchedRule.name}".`;
          const command = await storageService.create<VoiceCommandRecord>('commands', {
            transcript,
            detectedLanguage: language === 'auto' ? 'en' : language,
            detectedLanguageName: 'PIN Required',
            mode: 'actions',
            intent: 'pin_required',
            assistantReply: reply,
            linkedEntityType: 'action_rule',
            linkedEntityId: matchedRule.id,
          });
          setCommands(await storageService.list<VoiceCommandRecord>('commands'));
          if (settings.handsFreeMode && !options?.skipAutoSpeak) {
            speakInstantFeedback(reply, 'en');
          }
          const pinOutcome = {
            command,
            linkedLabel: 'Mobile & Web Assistant',
            assistantReply: reply,
          };
          setLastExecution(pinOutcome);
          return pinOutcome;
        }

        const outcome = await executeMatchedRule(matchedRule, transcript);
        const command = await storageService.create<VoiceCommandRecord>('commands', {
          transcript,
          detectedLanguage: language === 'auto' ? 'en' : language,
          detectedLanguageName: 'Action Trigger',
          mode: 'actions',
          intent: matchedRule.targetType === 'webhook' ? 'webhook_trigger' : 'app_action',
          assistantReply: outcome.message,
          linkedEntityType: 'action_rule',
          linkedEntityId: matchedRule.id,
        });
        setCommands(await storageService.list<VoiceCommandRecord>('commands'));
        if (settings.handsFreeMode && !options?.skipAutoSpeak) {
          speakInstantFeedback(outcome.message, language === 'auto' ? 'en' : language);
        }
        const ruleOutcome = {
          command,
          linkedLabel: 'Mobile & Web Assistant',
          assistantReply: outcome.message,
        };
        setLastExecution(ruleOutcome);
        return ruleOutcome;
      }

    }

    const manifest = moduleRegistry.getPromptManifest(customModules, enabledModuleIds);
    let result: Awaited<ReturnType<typeof aiProcessCommand>>['result'];
    try {
      const res = await aiProcessCommand({
        transcript,
        preferredModuleId,
        preferredLanguage: language,
        officeSignature: settings.officeSignature,
        modules: manifest,
      });
      result = res.result;
    } catch (err) {
      if (
        (preferredModuleId === 'auto' || preferredModuleId === 'actions') &&
        enabledModuleIds.includes('actions')
      ) {
        const fallbackDynamic = parseDynamicDeviceCommand(transcript);
        if (fallbackDynamic) {
          if (settings.voicePasscodeHash && !voiceUnlocked && fallbackDynamic.sensitive) {
            pendingSensitiveRef.current = async () => {
              const out = await executeDynamicParams(fallbackDynamic, transcript);
              return { ok: out.ok, message: out.message };
            };
            setAwaitingVoicePin(true);
            const reply = `Please say your secret voice passcode to run "${describeDeviceParams(fallbackDynamic)}".`;
            const command = await storageService.create<VoiceCommandRecord>('commands', {
              transcript,
              detectedLanguage: language === 'auto' ? 'en' : language,
              detectedLanguageName: 'PIN Required',
              mode: 'actions',
              intent: 'pin_required',
              assistantReply: reply,
              linkedEntityType: 'action_rule',
              linkedEntityId: 'actions',
            });
            setCommands(await storageService.list<VoiceCommandRecord>('commands'));
            if (settings.handsFreeMode && !options?.skipAutoSpeak) {
              speakInstantFeedback(reply, 'en');
            }
            const pinDynOutcome = {
              command,
              linkedLabel: 'Mobile & Web Assistant',
              assistantReply: reply,
            };
            setLastExecution(pinDynOutcome);
            return pinDynOutcome;
          }
          const out = await executeDynamicParams(fallbackDynamic, transcript);
          const command = await storageService.create<VoiceCommandRecord>('commands', {
            transcript,
            detectedLanguage: language === 'auto' ? 'en' : language,
            detectedLanguageName: 'Dynamic Device Control',
            mode: 'actions',
            intent: fallbackDynamic.action,
            assistantReply: out.message,
            linkedEntityType: 'action_rule',
            linkedEntityId: 'actions',
          });
          setCommands(await storageService.list<VoiceCommandRecord>('commands'));
          if (settings.handsFreeMode && !options?.skipAutoSpeak) {
            speakInstantFeedback(out.message, 'en');
          }
          const dynOutcome = {
            command,
            linkedLabel: out.launchAction.label,
            launchAction: out.launchAction,
            assistantReply: out.message,
          };
          setLastExecution(dynOutcome);
          return dynOutcome;
        }
        const fallbackInstant = matchInstantWebAction(transcript);
        if (fallbackInstant) {
          const out = await executeDynamicParams(
            buildDynamicParamsFromLaunchAction(fallbackInstant),
            transcript,
            fallbackInstant,
          );
          const command = await storageService.create<VoiceCommandRecord>('commands', {
            transcript,
            detectedLanguage: language === 'auto' ? 'en' : language,
            detectedLanguageName: 'Instant Action',
            mode: 'actions',
            intent: fallbackInstant.kind,
            assistantReply: out.message,
            linkedEntityType: 'action_rule',
            linkedEntityId: 'actions',
          });
          setCommands(await storageService.list<VoiceCommandRecord>('commands'));
          if (settings.handsFreeMode && !options?.skipAutoSpeak) {
            speakInstantFeedback(out.message, 'en');
          }
          const instantOutcome = {
            command,
            linkedLabel: out.launchAction.label,
            launchAction: out.launchAction,
            assistantReply: out.message,
          };
          setLastExecution(instantOutcome);
          return instantOutcome;
        }
      }
      throw err;
    }

    let linkedEntityType: string | null = null;
    let linkedEntityId: string | null = null;
    let linkedLabel: string | undefined;
    let launchAction: AssistantLaunchAction | undefined;
    let createdEmail: EmailDraftRecord | null = null;
    let createdTask: TaskRecord | null = null;

    if (result.targetModuleId === 'shopkeeper' && result.posBill?.items?.length) {
      const items = result.posBill.items.map((i) => {
        const qty = Number(i.quantity) || 1;
        const unitPrice = Number(i.unitPrice) || 0;
        return {
          name: i.name,
          quantity: qty,
          unit: i.unit || 'pcs',
          unitPrice,
          lineTotal: qty * unitPrice,
        };
      });
      const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
      const discount = Math.max(0, Number(result.posBill.discount) || 0);
      const taxPercent = Math.max(0, Number(result.posBill.taxPercent) || 0);
      const afterDiscount = Math.max(0, subtotal - discount);
      const total = afterDiscount + (afterDiscount * taxPercent) / 100;
      const cashReceived = Math.max(0, Number(result.posBill.cashReceived) || 0);
      const savedBill = await handleSavePosBill({
        billNumber: makeBillSerial(),
        customerName: result.posBill.customerName || '',
        customerPhone: result.posBill.customerPhone || '',
        currency: result.posBill.currency || settings.defaultCurrency || 'PKR',
        items,
        subtotal,
        discount,
        taxPercent,
        total,
        cashReceived,
        changeDue: cashReceived > total ? cashReceived - total : 0,
        paymentMethod: result.posBill.paymentMethod || 'cash',
        notes: result.posBill.notes || '',
        rawDictation: transcript,
        language: result.detectedLanguage || 'en',
      });
      linkedEntityType = 'pos_bill';
      linkedEntityId = savedBill.id;
      linkedLabel = 'Open Receipt / PDF';
    } else if (result.targetModuleId === 'doctor' && result.prescription?.patientName) {
      const savedRx = await handleSavePrescription({
        rxNumber: makeRxSerial(),
        patientName: result.prescription.patientName,
        patientAge: result.prescription.patientAge || '',
        patientGender: result.prescription.patientGender || 'Male',
        vitals: result.prescription.vitals || {},
        complaint: result.prescription.complaint || '',
        diagnosis: result.prescription.diagnosis || '',
        medications: result.prescription.medications || [],
        adviceEn: result.prescription.adviceEn || '',
        adviceUr: result.prescription.adviceLocal || '',
        followUpDate: result.prescription.followUpDate || '',
        rawDictation: transcript,
        language:
          result.detectedLanguage === 'en' ? 'ur' : result.detectedLanguage || 'ur',
        status: 'issued',
      });
      linkedEntityType = 'prescription';
      linkedEntityId = savedRx.id;
      linkedLabel = 'Open Prescription';
    } else if (result.targetModuleId === 'finance' && result.financeResult) {
      for (const entry of result.financeResult.entries || []) {
        if (!entry.title?.trim() || !(Number(entry.amount) > 0)) continue;
        await handleCreateFinanceEntry({
          type: entry.type === 'income' ? 'income' : 'expense',
          title: entry.title.trim(),
          amount: Number(entry.amount),
          currency: entry.currency || settings.defaultCurrency || 'PKR',
          category: entry.category || 'General',
          date: entry.date || new Date().toISOString().slice(0, 10),
          notes: entry.notes || '',
          language: result.detectedLanguage || 'en',
        });
      }
      for (const g of result.financeResult.groceryItems || []) {
        if (!g.name?.trim()) continue;
        await handleCreateGrocery({
          name: g.name.trim(),
          quantity: g.quantity || '',
          estimatedPrice: Number(g.estimatedPrice) || 0,
          currency: g.currency || settings.defaultCurrency || 'PKR',
          checked: false,
          language: result.detectedLanguage || 'en',
        });
      }
      linkedEntityType = 'finance_entry';
      linkedEntityId = 'finance';
      linkedLabel = 'Open Finance & List';
    } else if (result.targetModuleId === 'realestate' && result.realEstateResult) {
      if (result.realEstateResult.mode === 'client_lead' && result.realEstateResult.lead) {
        const savedLead = await handleSaveLead({
          ...result.realEstateResult.lead,
          currency: result.realEstateResult.lead.currency || settings.defaultCurrency || 'PKR',
          language: result.detectedLanguage || 'en',
        });
        linkedEntityType = 'property';
        linkedEntityId = savedLead.id;
        linkedLabel = 'Open Real Estate';
      } else if (result.realEstateResult.property) {
        const savedProp = await handleSaveProperty({
          ...result.realEstateResult.property,
          currency: result.realEstateResult.property.currency || settings.defaultCurrency || 'PKR',
          status: 'available',
          language: result.detectedLanguage || 'en',
          rawDictation: transcript,
        });
        linkedEntityType = 'property';
        linkedEntityId = savedProp.id;
        linkedLabel = 'Open Property Card';
      }
    } else if (result.targetModuleId === 'actions' && result.webAction) {
      const parsedAction = toSafeLaunchAction(result.webAction);
      if (parsedAction) {
        const out = await executeDynamicParams(
          buildDynamicParamsFromLaunchAction(parsedAction),
          transcript,
          parsedAction,
        );
        launchAction = out.launchAction;
      }
      linkedEntityType = 'action_rule';
      linkedEntityId = 'actions';
      linkedLabel = launchAction?.label || 'Open Assistant';
    } else if (
      result.targetModuleId === 'office' &&
      result.intent === 'draft_email' &&
      result.emailDraft?.subject
    ) {
      createdEmail = await handleSaveEmail({
        toAddress: result.emailDraft.toAddress || '',
        ccAddress: '',
        subject: result.emailDraft.subject,
        body: result.emailDraft.body || '',
        tone: result.emailDraft.tone || 'formal',
        language: result.emailDraft.language || result.detectedLanguage || 'en',
        status: 'draft',
        rawDictation: transcript,
      });
      linkedEntityType = 'email_draft';
      linkedEntityId = createdEmail.id;
      linkedLabel = 'Open Email Draft';
    } else if (
      result.targetModuleId === 'office' &&
      result.intent === 'create_task' &&
      result.task?.title
    ) {
      createdTask = await handleCreateTask({
        title: result.task.title,
        description: result.task.description || '',
        priority: result.task.priority || 'medium',
        status: 'todo',
        dueDate: result.task.dueDate || '',
        category: result.task.category || 'office',
        language: result.task.language || result.detectedLanguage || 'en',
      });
      linkedEntityType = 'task';
      linkedEntityId = createdTask.id;
      linkedLabel = 'Open Task';
    } else if (result.genericRecord?.title) {
      const targetMod = moduleRegistry.getById(result.targetModuleId, customModules);
      if (targetMod) {
        const savedRec = await handleSaveModuleRecord({
          moduleId: targetMod.id,
          title: result.genericRecord.title,
          fields: result.genericRecord.fields || {},
          language: result.detectedLanguage || 'en',
          rawDictation: transcript,
        });
        linkedEntityType = 'module_record';
        linkedEntityId = savedRec.id;
        linkedLabel = `Open ${targetMod.name}`;
      }
    }

    const correctedCommand =
      result.correctedCommand?.trim() || result.webAction?.correctedCommand?.trim() || undefined;

    const command = await storageService.create<VoiceCommandRecord>('commands', {
      transcript,
      correctedCommand,
      detectedLanguage: result.detectedLanguage || 'en',
      detectedLanguageName: result.detectedLanguageName || '',
      mode: result.targetModuleId || 'general',
      intent: result.intent || 'general_reply',
      assistantReply: result.assistantReply,
      linkedEntityType,
      linkedEntityId,
    });
    setCommands(await storageService.list<VoiceCommandRecord>('commands'));

    if (settings.handsFreeMode && !options?.skipAutoSpeak && result.assistantReply) {
      speakInstantFeedback(result.assistantReply, result.detectedLanguage || 'en');
    }

    const finalOutcome = {
      command,
      linkedLabel,
      launchAction,
      createdEmail,
      createdTask,
      assistantReply: result.assistantReply,
    };
    setLastExecution({
      command,
      linkedLabel,
      launchAction,
    });
    return finalOutcome;
  };

  const activeModule = useMemo(
    () => moduleRegistry.getById(section, customModules),
    [section, customModules],
  );

  const sectionLabel =
    section === 'dashboard'
      ? 'Command Center'
      : section === 'modules'
        ? 'Module Registry'
        : section === 'office'
          ? `Office Mode / ${officeTab === 'emails' ? 'Email Drafts' : 'Tasks'}`
          : activeModule?.name || section;

  const renderSidebarContent = (onAfterClick?: () => void) => (
    <>
      <div className="p-5 space-y-7">
        <div className="px-2">
          <span className="text-lg font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
            VoxaOS
          </span>
        </div>

        <nav className="space-y-1">
          <button
            type="button"
            onClick={() => {
              handleNavigate('dashboard');
              onAfterClick?.();
            }}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              section === 'dashboard'
                ? 'bg-[#F0FDFA] dark:bg-[#0D2624] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'text-[#526071] dark:text-[#8B97A6] hover:bg-[#F7F8FA] dark:hover:bg-[#1B222C]'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span>Command Center</span>
          </button>

          <div className="pt-4 pb-1 px-3">
            <span className="text-[11px] font-medium text-[#64748B] dark:text-[#8B97A6]">
              Active Modes
            </span>
          </div>

          {enabledModules.map((mod) => {
            const active = section === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => {
                  handleNavigate(mod.id);
                  onAfterClick?.();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#F0FDFA] dark:bg-[#0D2624] text-[#0F766E] dark:text-[#5EEAD4]'
                    : 'text-[#526071] dark:text-[#8B97A6] hover:bg-[#F7F8FA] dark:hover:bg-[#1B222C]'
                }`}
              >
                <ModuleIcon iconKey={mod.iconKey} className="w-4 h-4 shrink-0" />
                <span className="truncate">{mod.name}</span>
              </button>
            );
          })}

          <div className="pt-4">
            <button
              type="button"
              onClick={() => {
                handleNavigate('modules');
                onAfterClick?.();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'modules'
                  ? 'bg-[#F0FDFA] dark:bg-[#0D2624] text-[#0F766E] dark:text-[#5EEAD4]'
                  : 'text-[#526071] dark:text-[#8B97A6] hover:bg-[#F7F8FA] dark:hover:bg-[#1B222C]'
              }`}
            >
              <Blocks className="w-4 h-4 shrink-0" />
              <span>Modules</span>
            </button>
          </div>
        </nav>
      </div>

      <div className="p-4 border-t border-[#ECEFF3] dark:border-[#202731]">
        <button
          type="button"
          onClick={() => {
            onAfterClick?.();
            setSettingsOpen(true);
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#526071] dark:text-[#8B97A6] hover:bg-[#F7F8FA] dark:hover:bg-[#1B222C] cursor-pointer"
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>Settings &amp; Backup</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] dark:bg-[#0D1117] text-[#111827] dark:text-[#F0F3F6]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex flex-col w-[248px] shrink-0 border-r border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#12161D] justify-between">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[82vw] bg-white dark:bg-[#12161D] border-r border-[#E2E6EC] dark:border-[#242C37] flex flex-col justify-between z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute top-4 right-4 p-1.5 rounded-lg text-[#64748B] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarContent(() => setMobileMenuOpen(false))}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-14 px-4 sm:px-8 border-b border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#12161D] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 rounded-lg text-[#526071] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-[#526071] dark:text-[#8B97A6] truncate">
              VoxaOS <span className="mx-1.5 text-[#CBD5E1] dark:text-[#475569]">/</span>
              <span className="text-[#111827] dark:text-[#F0F3F6]">{sectionLabel}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((v) => !v)}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-[#526071] dark:text-[#8B97A6] hover:bg-[#F1F3F6] dark:hover:bg-[#1E2530] cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#242C37] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Settings
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-8 py-8 space-y-6">
          {scheduledAlert && (
            <div
              role="status"
              className="rounded-xl border border-[#0F766E] dark:border-[#115E59] bg-[#F0FDFA] dark:bg-[#0D2624] p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-[#0F766E] dark:text-[#5EEAD4]">
                  Scheduled Task Triggered · {scheduledAlert.title}
                </p>
                <p className="text-xs text-[#111827] dark:text-[#F0F3F6]">
                  {scheduledAlert.message}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {scheduledAlert.fallbackUrl && (
                  <a
                    href={scheduledAlert.fallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0F766E] text-white"
                  >
                    Open Fallback
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setScheduledAlert(null)}
                  className="px-2.5 py-1.5 text-xs text-[#526071] dark:text-[#9CA8B8] hover:text-[#111827] dark:hover:text-[#F0F3F6] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {section === 'dashboard' ? (
            <DashboardView
              summary={summary}
              recentActionLogs={actionLogs.slice(0, 6)}
              professionModules={professionModules}
              lastExecution={lastExecution}
              handsFreeBar={
                <HandsFreeBar
                  enabled={Boolean(settings.handsFreeMode)}
                  language={language}
                  wakePhrase={settings.wakePhrase || 'Hey VoxaOS'}
                  requireWakePhrase={settings.requireWakePhrase !== false}
                  hasPasscode={Boolean(settings.voicePasscodeHash)}
                  isUnlocked={voiceUnlocked}
                  awaitingPin={awaitingVoicePin}
                  isBusy={voiceBusy}
                  onToggleEnabled={handleToggleHandsFree}
                  onCommand={async (spokenText) => {
                    setVoiceBusy(true);
                    try {
                      const out = await handleProcessUniversalCommand(spokenText, 'auto', {
                        skipAutoSpeak: true,
                      });
                      return {
                        reply: out.assistantReply,
                        lang: out.command.detectedLanguage || 'en',
                      };
                    } finally {
                      setVoiceBusy(false);
                    }
                  }}
                  onSubmitPin={handleSubmitVoicePin}
                  onToggleLock={() => {
                    setVoiceUnlocked((v) => !v);
                    setAwaitingVoicePin(false);
                    pendingSensitiveRef.current = null;
                  }}
                  onOpenSettings={() => {
                    setSettingsFocusFiles(false);
                    setSettingsOpen(true);
                  }}
                />
              }
              handsFreeMode={Boolean(settings.handsFreeMode)}
              onToggleHandsFree={handleToggleHandsFree}
              language={language}
              defaultTranslateTarget={settings.targetTranslateLanguage}
              preferredVoice={settings.preferredVoice}
              enabledModuleNames={enabledModules.map((m) => m.name)}
              onLanguageChange={setLanguage}
              onRunCommand={(transcript) => handleProcessUniversalCommand(transcript, 'auto')}
              onDeleteCommand={handleDeleteCommand}
              onNavigate={handleNavigate}
            />
          ) : section === 'modules' ? (
            <ModulesView
              allModules={allModules}
              enabledIds={enabledModuleIds}
              customEntities={customModules}
              onToggleEnabled={handleToggleModule}
              onOpenModule={(id) => handleNavigate(id)}
              onCreateCustomModule={handleCreateCustomModule}
              onDeleteCustomModule={handleDeleteCustomModule}
            />
          ) : section === 'shopkeeper' ? (
            <ShopkeeperModeView
              bills={posBills}
              settings={settings}
              language={language}
              selectedId={selectedEntityId}
              onLanguageChange={setLanguage}
              onSaveBill={handleSavePosBill}
              onDeleteBill={handleDeletePosBill}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          ) : section === 'doctor' ? (
            <DoctorModeView
              prescriptions={prescriptions}
              settings={settings}
              language={language}
              selectedId={selectedEntityId}
              onLanguageChange={setLanguage}
              onSavePrescription={handleSavePrescription}
              onDeletePrescription={handleDeletePrescription}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          ) : section === 'office' ? (
            <OfficeModeView
              emails={emails}
              tasks={tasks}
              settings={settings}
              language={language}
              activeTab={officeTab}
              selectedId={selectedEntityId}
              onTabChange={setOfficeTab}
              onLanguageChange={setLanguage}
              onRunOfficeVoice={(transcript) => handleProcessUniversalCommand(transcript, 'office')}
              onSaveEmail={handleSaveEmail}
              onDeleteEmail={handleDeleteEmail}
              onCreateTask={handleCreateTask}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
            />
          ) : section === 'finance' ? (
            <FinanceModeView
              entries={financeEntries}
              groceries={groceryItems}
              settings={settings}
              language={language}
              onLanguageChange={setLanguage}
              onCreateEntry={handleCreateFinanceEntry}
              onDeleteEntry={handleDeleteFinanceEntry}
              onCreateGrocery={handleCreateGrocery}
              onUpdateGrocery={handleUpdateGrocery}
              onDeleteGrocery={handleDeleteGrocery}
            />
          ) : section === 'realestate' ? (
            <RealEstateModeView
              properties={properties}
              leads={clientLeads}
              settings={settings}
              language={language}
              selectedId={selectedEntityId}
              onLanguageChange={setLanguage}
              onSaveProperty={handleSaveProperty}
              onDeleteProperty={handleDeleteProperty}
              onSaveLead={handleSaveLead}
              onDeleteLead={handleDeleteLead}
            />
          ) : section === 'actions' ? (
            <ActionExecutorView
              rules={webhookRules}
              logs={actionLogs}
              scheduledTasks={scheduledTasks}
              macrodroidWebhookUrl={settings.macrodroidWebhookUrl || ''}
              language={language}
              onLanguageChange={setLanguage}
              onSaveRule={handleSaveRule}
              onDeleteRule={handleDeleteRule}
              onExecuteTranscript={handleExecuteActionTranscript}
              onTestRule={handleTestWebhookRule}
              onClearLogs={handleClearActionLogs}
              onCreateScheduledTask={handleCreateScheduledTask}
              onRunScheduledTask={handleFireScheduledTask}
              onCancelScheduledTask={handleCancelScheduledTask}
              onDeleteScheduledTask={handleDeleteScheduledTask}
            />
          ) : activeModule ? (
            <GenericModuleView
              module={activeModule}
              records={moduleRecords}
              settings={settings}
              language={language}
              selectedId={selectedEntityId}
              onLanguageChange={setLanguage}
              onSaveRecord={handleSaveModuleRecord}
              onDeleteRecord={handleDeleteModuleRecord}
            />
          ) : null}
        </main>
      </div>

      <SettingsModal
        open={settingsOpen}
        focusFiles={settingsFocusFiles}
        settings={settings}
        onClose={() => {
          setSettingsOpen(false);
          setSettingsFocusFiles(false);
        }}
        onSaved={handleSaveSettings}
        onDataImported={hydrateFromStorage}
        onInstallMacroDroidRules={handleInstallMacroDroidRules}
      />
      <ToastHost />
    </div>
  );
}
