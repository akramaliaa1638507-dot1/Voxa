import { detectTextDirection, isUrduScript } from './lib/languages.ts';

export type AppSection = 'dashboard' | 'modules' | string;
export type OfficeTab = 'emails' | 'tasks';
export type LanguageOption = string;

export interface UserSettings {
  defaultLanguage: string;
  targetTranslateLanguage: string;
  preferredVoice: string;
  preferredTtsVoice?: string;
  handsFreeMode: boolean;
  wakePhrase: string;
  requireWakePhrase: boolean;
  voicePasscodeHash: string;
  macrodroidWebhookUrl: string;
  defaultCurrency: string;
  monthlyBudget: number;
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  clinicName: string;
  doctorName: string;
  doctorCredentials: string;
  licenseNumber: string;
  clinicPhone: string;
  clinicAddress: string;
  officeSignature: string;
  agencyName: string;
  agencyPhone: string;
}

export const DEFAULT_SETTINGS: UserSettings = {
  defaultLanguage: 'auto',
  targetTranslateLanguage: 'ur',
  preferredVoice: 'Charon',
  preferredTtsVoice: 'auto-male',
  handsFreeMode: false,
  wakePhrase: 'Hey VoxaOS',
  requireWakePhrase: true,
  voicePasscodeHash: '',
  macrodroidWebhookUrl: '',
  defaultCurrency: 'PKR',
  monthlyBudget: 100000,
  shopName: 'Voxa Mart & General Store',
  shopPhone: '',
  shopAddress: '',
  clinicName: 'Al-Shifa Medical Clinic',
  doctorName: 'Dr. ',
  doctorCredentials: 'MBBS, FCPS',
  licenseNumber: '',
  clinicPhone: '',
  clinicAddress: '',
  officeSignature: '',
  agencyName: 'Voxa Estates',
  agencyPhone: '',
};

export interface MedicationItem {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructionsEn: string;
  instructionsUr: string;
}

export interface PatientVitals {
  bp?: string;
  temp?: string;
  pulse?: string;
  weight?: string;
}

export interface PrescriptionRecord {
  id: string;
  rxNumber: string;
  patientName: string;
  patientAge: string;
  patientGender: string;
  vitals: PatientVitals;
  complaint: string;
  diagnosis: string;
  medications: MedicationItem[];
  adviceEn: string;
  adviceUr: string;
  followUpDate: string;
  rawDictation: string;
  language?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailDraftRecord {
  id: string;
  toAddress: string;
  ccAddress: string;
  subject: string;
  body: string;
  tone: string;
  language: string;
  status: string;
  rawDictation: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  dueDate: string;
  category: string;
  language: string;
  sourceCommandId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VoiceCommandRecord {
  id: string;
  transcript: string;
  correctedCommand?: string;
  detectedLanguage: string;
  detectedLanguageName?: string;
  mode: string;
  intent: string;
  assistantReply: string;
  linkedEntityType: string | null;
  linkedEntityId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GenericModuleRecord {
  id: string;
  moduleId: string;
  title: string;
  fields: Record<string, string>;
  language: string;
  rawDictation: string;
  createdAt: string;
  updatedAt: string;
}

export type BuiltInAppActionId =
  | 'open_settings'
  | 'manage_files'
  | 'toggle_theme'
  | 'export_backup'
  | 'open_modules'
  | 'open_doctor'
  | 'open_office';

export interface WebhookRule {
  id: string;
  name: string;
  description: string;
  triggers: string[];
  targetType: 'app_action' | 'webhook';
  appActionId?: BuiltInAppActionId;
  webhookUrl?: string;
  httpMethod?: 'POST' | 'GET' | 'PUT';
  payloadTemplate?: string;
  customHeaderName?: string;
  customHeaderValue?: string;
  enabled: boolean;
  sensitive?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActionLogRecord {
  id: string;
  ruleId: string;
  ruleName: string;
  targetType: 'app_action' | 'webhook';
  spokenText: string;
  language: string;
  status: 'success' | 'error';
  httpStatus?: number;
  triggeredUrl?: string;
  deliveryMode?: 'proxy' | 'no-cors';
  responsePreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface PosLineItem {
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

export interface PosBillRecord {
  id: string;
  billNumber: string;
  customerName: string;
  customerPhone: string;
  currency: string;
  items: PosLineItem[];
  subtotal: number;
  discount: number;
  taxPercent: number;
  total: number;
  cashReceived: number;
  changeDue: number;
  paymentMethod: 'cash' | 'card' | 'transfer' | 'credit';
  notes: string;
  rawDictation: string;
  language: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceEntryRecord {
  id: string;
  type: 'expense' | 'income';
  title: string;
  amount: number;
  currency: string;
  category: string;
  date: string;
  notes: string;
  language: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroceryItemRecord {
  id: string;
  name: string;
  quantity: string;
  estimatedPrice: number;
  currency: string;
  checked: boolean;
  language: string;
  createdAt: string;
  updatedAt: string;
}

export interface PropertyRecord {
  id: string;
  recordKind: 'listing' | 'rent_agreement' | 'sale_agreement';
  title: string;
  dealType: 'sale' | 'rent';
  propertyType: string;
  location: string;
  size: string;
  bedrooms: string;
  price: number;
  currency: string;
  contactName: string;
  contactPhone: string;
  highlights: string;
  agreementBody: string;
  status: 'available' | 'reserved' | 'closed';
  language: string;
  rawDictation: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientLeadRecord {
  id: string;
  clientName: string;
  clientPhone: string;
  dealType: 'sale' | 'rent';
  propertyType: string;
  preferredLocation: string;
  maxBudget: number;
  minBedrooms: string;
  currency: string;
  notes: string;
  language: string;
  createdAt: string;
  updatedAt: string;
}

export type DynamicDeviceActionType =
  | 'open_app'
  | 'play_media'
  | 'send_message'
  | 'click'
  | 'type'
  | 'toggle_wifi'
  | 'reminder';

export interface DynamicDeviceParams {
  action: DynamicDeviceActionType;
  app: string;
  query: string;
  button: string;
  recipient?: string;
  targetUrl?: string;
  sensitive?: boolean;
}

export interface ScheduledVoiceTaskRecord {
  id: string;
  title: string;
  rawCommand: string;
  scheduledFor: string;
  status: 'pending' | 'executed' | 'failed' | 'cancelled';
  params: DynamicDeviceParams;
  fallbackUrl?: string;
  lastResult?: string;
  executedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantLaunchAction {
  kind:
    | 'google_search'
    | 'youtube_search'
    | 'maps_navigation'
    | 'news_search'
    | 'open_website'
    | 'whatsapp_chat'
    | 'phone_call'
    | 'email'
    | 'device_action';
  label: string;
  url: string;
  summary: string;
  correctedCommand?: string;
  dynamicParams?: DynamicDeviceParams;
  webhookDispatched?: boolean;
  webhookStatus?: string;
}

export interface DashboardSummary {
  stats: {
    voiceCommands: number;
    prescriptions: number;
    emailDrafts: number;
    openTasks: number;
    moduleRecords: number;
    activeActions: number;
    posBills: number;
    todaySales: number;
    financeEntries: number;
    properties: number;
  };
  recentCommands: VoiceCommandRecord[];
  recentPrescriptions: PrescriptionRecord[];
  recentEmails: EmailDraftRecord[];
  recentTasks: TaskRecord[];
}

export function isUrduText(text: string): boolean {
  return isUrduScript(text) || detectTextDirection(text) === 'rtl';
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (Number.isNaN(diffSec) || diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
