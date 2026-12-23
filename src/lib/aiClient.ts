import { getLanguageMeta } from './languages.ts';

const DEFAULT_TIMEOUT_MS = 28000;
const AUDIO_TIMEOUT_MS = 40000;

async function postAiJson<T>(
  url: string,
  payload: unknown,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status}).`);
    }
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('The request timed out. Please try again with a shorter command.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface ModuleManifestPayload {
  id: string;
  name: string;
  description: string;
  systemPromptTemplate: string;
  routingKeywords: string[];
  fields: Array<{
    key: string;
    label: string;
    type: string;
    description?: string;
  }>;
}

export async function aiTranscribe(audioBase64: string, mimeType: string, languageHint = 'auto') {
  const data = await postAiJson<{ transcript: string }>(
    '/api/ai/transcribe',
    { audioBase64, mimeType, languageHint },
    AUDIO_TIMEOUT_MS,
  );
  return data.transcript;
}

export async function aiSpeak(text: string, languageCode = 'en', voice = 'Kore') {
  const meta = getLanguageMeta(languageCode);
  return postAiJson<{ audioBase64: string; mimeType: string }>(
    '/api/ai/tts',
    { text, languageBcp47: meta.bcp47 || 'en-US', voice },
    AUDIO_TIMEOUT_MS,
  );
}

export async function aiProcessCommand(params: {
  transcript: string;
  preferredModuleId?: string;
  preferredLanguage?: string;
  officeSignature?: string;
  modules: ModuleManifestPayload[];
}) {
  return postAiJson<{
    result: {
      detectedLanguage: string;
      detectedLanguageName: string;
      targetModuleId: string;
      intent: string;
      correctedCommand?: string;
      assistantReply: string;
      prescription?: {
        detectedLanguage: string;
        detectedLanguageName: string;
        patientName: string;
        patientAge: string;
        patientGender: string;
        vitals: { bp?: string; temp?: string; pulse?: string; weight?: string };
        complaint: string;
        diagnosis: string;
        medications: Array<{
          name: string;
          dosage: string;
          frequency: string;
          duration: string;
          instructionsEn: string;
          instructionsUr: string;
        }>;
        adviceEn: string;
        adviceLocal: string;
        followUpDate: string;
      };
      posBill?: ParsedPosBillResponse;
      financeResult?: ParsedFinanceResponse;
      realEstateResult?: ParsedRealEstateResponse;
      webAction?: ParsedWebActionResponse;
      emailDraft?: {
        toAddress: string;
        subject: string;
        body: string;
        tone: 'formal' | 'warm' | 'concise' | 'urgent';
        language: string;
      };
      task?: {
        title: string;
        description: string;
        priority: 'high' | 'medium' | 'low';
        dueDate: string;
        category: string;
        language: string;
      };
      genericRecord?: {
        title: string;
        fields: Record<string, string>;
      };
    };
  }>('/api/ai/process', params);
}

export async function aiParsePrescription(dictation: string, languageHint = 'auto') {
  return postAiJson<{
    prescription: {
      detectedLanguage: string;
      detectedLanguageName: string;
      patientName: string;
      patientAge: string;
      patientGender: string;
      vitals: { bp?: string; temp?: string; pulse?: string; weight?: string };
      complaint: string;
      diagnosis: string;
      medications: Array<{
        name: string;
        dosage: string;
        frequency: string;
        duration: string;
        instructionsEn: string;
        instructionsUr: string;
      }>;
      adviceEn: string;
      adviceLocal: string;
      followUpDate: string;
    };
  }>('/api/ai/parse-prescription', { dictation, languageHint });
}

export async function aiRefineEmail(params: {
  subject: string;
  body: string;
  tone: string;
  action: 'polish' | 'translate' | 'shorten' | 'expand' | 'compose';
  targetLanguage?: string;
  instruction?: string;
  officeSignature?: string;
}) {
  return postAiJson<{ subject: string; body: string; language: string }>(
    '/api/ai/refine-email',
    params,
  );
}

export async function aiExtractModuleRecord(params: {
  moduleName: string;
  systemPromptTemplate: string;
  fields: Array<{ key: string; label: string; type: string; description?: string }>;
  input: string;
  languageHint?: string;
}) {
  return postAiJson<{
    detectedLanguage: string;
    detectedLanguageName: string;
    title: string;
    fields: Record<string, string>;
    assistantReply: string;
  }>('/api/ai/extract-module', params);
}

export interface ParsedPosBillResponse {
  detectedLanguage: string;
  detectedLanguageName: string;
  customerName: string;
  customerPhone: string;
  currency: string;
  items: Array<{ name: string; quantity: number; unit: string; unitPrice: number }>;
  discount: number;
  taxPercent: number;
  cashReceived: number;
  paymentMethod: 'cash' | 'card' | 'transfer' | 'credit';
  notes: string;
}

export interface ParsedFinanceResponse {
  detectedLanguage: string;
  detectedLanguageName: string;
  entries: Array<{
    type: 'expense' | 'income';
    title: string;
    amount: number;
    currency: string;
    category: string;
    date: string;
    notes: string;
  }>;
  groceryItems: Array<{
    name: string;
    quantity: string;
    estimatedPrice: number;
    currency: string;
  }>;
  assistantReply: string;
}

export interface ParsedRealEstateResponse {
  detectedLanguage: string;
  detectedLanguageName: string;
  mode: 'listing' | 'rent_agreement' | 'sale_agreement' | 'client_lead';
  property?: {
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
  };
  lead?: {
    clientName: string;
    clientPhone: string;
    dealType: 'sale' | 'rent';
    propertyType: string;
    preferredLocation: string;
    maxBudget: number;
    minBedrooms: string;
    currency: string;
    notes: string;
  };
  assistantReply: string;
}

export interface ParsedWebActionResponse {
  detectedLanguage: string;
  actionKind:
    | 'google_search'
    | 'youtube_search'
    | 'maps_navigation'
    | 'news_search'
    | 'open_website'
    | 'whatsapp_chat'
    | 'phone_call'
    | 'email'
    | 'none';
  query: string;
  url: string;
  phone: string;
  message: string;
  label: string;
  correctedCommand?: string;
  assistantReply: string;
}

export async function aiParsePosBill(
  dictation: string,
  languageHint = 'auto',
  defaultCurrency = 'PKR',
) {
  return postAiJson<{ bill: ParsedPosBillResponse }>('/api/ai/parse-pos-bill', {
    dictation,
    languageHint,
    defaultCurrency,
  });
}

export async function aiParseFinance(
  dictation: string,
  languageHint = 'auto',
  defaultCurrency = 'PKR',
) {
  return postAiJson<{ result: ParsedFinanceResponse }>('/api/ai/parse-finance', {
    dictation,
    languageHint,
    defaultCurrency,
  });
}

export async function aiParseRealEstate(
  dictation: string,
  languageHint = 'auto',
  defaultCurrency = 'PKR',
  agencyName = '',
) {
  return postAiJson<{ result: ParsedRealEstateResponse }>('/api/ai/parse-realestate', {
    dictation,
    languageHint,
    defaultCurrency,
    agencyName,
  });
}

export async function aiParseAssistantAction(command: string, languageHint = 'auto') {
  return postAiJson<{ action: ParsedWebActionResponse }>('/api/ai/parse-assistant-action', {
    command,
    languageHint,
  });
}

export async function aiTranslate(params: {
  targetLanguage: string;
  text?: string;
  fields?: Record<string, string>;
}) {
  return postAiJson<{
    translatedText?: string;
    translatedFields?: Record<string, string>;
    language: string;
  }>('/api/ai/translate', params);
}
