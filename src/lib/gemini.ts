import { GoogleGenAI } from '@google/genai';
import type { MedicationItem, PatientVitals } from '../db/schema.ts';

// Fast, high-quota model for structured JSON parsing across all VoxaOS modules
// (gemini-2.5-flash returns 404 for new keys; gemini-helium hits 20/day free-tier limit)
const FAST_TEXT_MODEL = 'gemini-3.5-flash-lite';

// Shared default client for Interactions API text & structured extraction
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client required for gemini-3.5-transcribe and gemini-3.8-flash-lite-tts
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export interface ModuleManifestItem {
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

export interface ParsedPrescriptionPayload {
  detectedLanguage: string;
  detectedLanguageName: string;
  patientName: string;
  patientAge: string;
  patientGender: string;
  vitals: PatientVitals;
  complaint: string;
  diagnosis: string;
  medications: MedicationItem[];
  adviceEn: string;
  adviceLocal: string;
  followUpDate: string;
}

export interface ParsedPosBillPayload {
  detectedLanguage: string;
  detectedLanguageName: string;
  customerName: string;
  customerPhone: string;
  currency: string;
  items: Array<{
    name: string;
    quantity: number;
    unit: string;
    unitPrice: number;
  }>;
  discount: number;
  taxPercent: number;
  cashReceived: number;
  paymentMethod: 'cash' | 'card' | 'transfer' | 'credit';
  notes: string;
}

export interface ParsedFinancePayload {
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

export interface ParsedRealEstatePayload {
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

export interface ParsedWebActionPayload {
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
  correctedCommand: string;
  assistantReply: string;
}

export interface UniversalCommandResult {
  detectedLanguage: string;
  detectedLanguageName: string;
  targetModuleId: string;
  intent: string;
  correctedCommand?: string;
  assistantReply: string;
  prescription?: ParsedPrescriptionPayload;
  posBill?: ParsedPosBillPayload;
  financeResult?: ParsedFinancePayload;
  realEstateResult?: ParsedRealEstatePayload;
  webAction?: ParsedWebActionPayload;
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
}

function safeJsonParse<T>(raw: string | undefined, errorLabel: string): T {
  if (!raw || !raw.trim()) {
    throw new Error(`${errorLabel}: empty model response.`);
  }
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

export async function transcribeAudioBase64(
  base64Audio: string,
  mimeType: string,
  languageHint?: string,
): Promise<string> {
  const hasSpecificHint = languageHint && languageHint !== 'auto';
  const hintText = hasSpecificHint
    ? `Transcribe this audio accurately in its spoken language (hint: ${languageHint}). Preserve proper nouns and technical/medical terms accurately. Output only the transcript text with no commentary or quotes.`
    : 'Automatically detect whatever language(s) are spoken in this audio (Urdu, English, Arabic, Hindi, Persian, Spanish, French, German, Chinese, Japanese, Turkish, Portuguese, or any other global language including code-switching). Transcribe accurately in the native script of the spoken language. Output only the transcript text with no commentary or quotes.';

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: base64Audio,
        mime_type: mimeType || 'audio/webm',
      },
      {
        type: 'text',
        text: hintText,
      },
    ],
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Could not detect any speech in the recording. Please try speaking again.');
  }
  return text;
}

export async function synthesizeSpeechBase64(
  text: string,
  languageBcp47: string = 'en-US',
  voice: string = 'Kore',
): Promise<{ data: string; mimeType: string }> {
  const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
  const selectedVoice = allowedVoices.includes(voice) ? voice : 'Kore';

  const speechConfig: Array<{ language?: string; voice: string }> = [
    {
      ...(languageBcp47 && languageBcp47 !== 'auto' ? { language: languageBcp47 } : {}),
      voice: selectedVoice,
    },
  ];

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: text.slice(0, 2000),
        annotations: [
          {
            type: 'speech_metadata',
            style: 'Warm, calm, articulate multilingual assistant speaking clearly in the text language',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: speechConfig,
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Voice synthesis returned empty audio.');
  }
  return {
    data: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
  };
}

const prescriptionSchema = {
  type: 'object',
  properties: {
    detectedLanguage: { type: 'string' },
    detectedLanguageName: { type: 'string' },
    patientName: { type: 'string' },
    patientAge: { type: 'string' },
    patientGender: { type: 'string' },
    vitals: {
      type: 'object',
      properties: {
        bp: { type: 'string' },
        temp: { type: 'string' },
        pulse: { type: 'string' },
        weight: { type: 'string' },
      },
    },
    complaint: { type: 'string' },
    diagnosis: { type: 'string' },
    medications: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          dosage: { type: 'string' },
          frequency: { type: 'string' },
          duration: { type: 'string' },
          instructionsEn: { type: 'string' },
          instructionsUr: { type: 'string' },
        },
        required: ['name', 'dosage', 'frequency', 'duration', 'instructionsEn', 'instructionsUr'],
      },
    },
    adviceEn: { type: 'string' },
    adviceLocal: { type: 'string' },
    followUpDate: { type: 'string' },
  },
  required: [
    'detectedLanguage',
    'detectedLanguageName',
    'patientName',
    'patientAge',
    'patientGender',
    'vitals',
    'complaint',
    'diagnosis',
    'medications',
    'adviceEn',
    'adviceLocal',
    'followUpDate',
  ],
};

const posBillSchema = {
  type: 'object',
  properties: {
    detectedLanguage: { type: 'string' },
    detectedLanguageName: { type: 'string' },
    customerName: { type: 'string' },
    customerPhone: { type: 'string' },
    currency: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string' },
          unitPrice: { type: 'number' },
        },
        required: ['name', 'quantity', 'unit', 'unitPrice'],
      },
    },
    discount: { type: 'number' },
    taxPercent: { type: 'number' },
    cashReceived: { type: 'number' },
    paymentMethod: { type: 'string', enum: ['cash', 'card', 'transfer', 'credit'] },
    notes: { type: 'string' },
  },
  required: [
    'detectedLanguage',
    'detectedLanguageName',
    'customerName',
    'customerPhone',
    'currency',
    'items',
    'discount',
    'taxPercent',
    'cashReceived',
    'paymentMethod',
    'notes',
  ],
};

const financeSchema = {
  type: 'object',
  properties: {
    detectedLanguage: { type: 'string' },
    detectedLanguageName: { type: 'string' },
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['expense', 'income'] },
          title: { type: 'string' },
          amount: { type: 'number' },
          currency: { type: 'string' },
          category: { type: 'string' },
          date: { type: 'string' },
          notes: { type: 'string' },
        },
        required: ['type', 'title', 'amount', 'currency', 'category', 'date', 'notes'],
      },
    },
    groceryItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          quantity: { type: 'string' },
          estimatedPrice: { type: 'number' },
          currency: { type: 'string' },
        },
        required: ['name', 'quantity', 'estimatedPrice', 'currency'],
      },
    },
    assistantReply: { type: 'string' },
  },
  required: ['detectedLanguage', 'detectedLanguageName', 'entries', 'groceryItems', 'assistantReply'],
};

const realEstateSchema = {
  type: 'object',
  properties: {
    detectedLanguage: { type: 'string' },
    detectedLanguageName: { type: 'string' },
    mode: { type: 'string', enum: ['listing', 'rent_agreement', 'sale_agreement', 'client_lead'] },
    property: {
      type: 'object',
      properties: {
        recordKind: { type: 'string', enum: ['listing', 'rent_agreement', 'sale_agreement'] },
        title: { type: 'string' },
        dealType: { type: 'string', enum: ['sale', 'rent'] },
        propertyType: { type: 'string' },
        location: { type: 'string' },
        size: { type: 'string' },
        bedrooms: { type: 'string' },
        price: { type: 'number' },
        currency: { type: 'string' },
        contactName: { type: 'string' },
        contactPhone: { type: 'string' },
        highlights: { type: 'string' },
        agreementBody: { type: 'string' },
      },
      required: [
        'recordKind',
        'title',
        'dealType',
        'propertyType',
        'location',
        'size',
        'bedrooms',
        'price',
        'currency',
        'contactName',
        'contactPhone',
        'highlights',
        'agreementBody',
      ],
    },
    lead: {
      type: 'object',
      properties: {
        clientName: { type: 'string' },
        clientPhone: { type: 'string' },
        dealType: { type: 'string', enum: ['sale', 'rent'] },
        propertyType: { type: 'string' },
        preferredLocation: { type: 'string' },
        maxBudget: { type: 'number' },
        minBedrooms: { type: 'string' },
        currency: { type: 'string' },
        notes: { type: 'string' },
      },
      required: [
        'clientName',
        'clientPhone',
        'dealType',
        'propertyType',
        'preferredLocation',
        'maxBudget',
        'minBedrooms',
        'currency',
        'notes',
      ],
    },
    assistantReply: { type: 'string' },
  },
  required: ['detectedLanguage', 'detectedLanguageName', 'mode', 'assistantReply'],
};

const webActionSchema = {
  type: 'object',
  properties: {
    detectedLanguage: { type: 'string' },
    actionKind: {
      type: 'string',
      enum: [
        'google_search',
        'youtube_search',
        'maps_navigation',
        'news_search',
        'open_website',
        'whatsapp_chat',
        'phone_call',
        'email',
        'none',
      ],
    },
    query: { type: 'string' },
    url: { type: 'string' },
    phone: { type: 'string' },
    message: { type: 'string' },
    label: { type: 'string' },
    correctedCommand: { type: 'string' },
    assistantReply: { type: 'string' },
  },
  required: [
    'detectedLanguage',
    'actionKind',
    'query',
    'url',
    'phone',
    'message',
    'label',
    'correctedCommand',
    'assistantReply',
  ],
};

export async function processUniversalCommand(params: {
  transcript: string;
  preferredModuleId?: string;
  preferredLanguage?: string;
  officeSignature?: string;
  modules: ModuleManifestItem[];
}): Promise<UniversalCommandResult> {
  const today = new Date().toISOString().slice(0, 10);
  const {
    transcript,
    preferredModuleId = 'auto',
    preferredLanguage = 'auto',
    officeSignature = '',
    modules,
  } = params;

  const moduleSummary = modules
    .map(
      (m) =>
        `- id: "${m.id}" | name: "${m.name}" | description: ${m.description} | keywords: ${m.routingKeywords.join(', ')} | fields: ${m.fields.map((f) => `${f.key} (${f.label})`).join(', ')} | prompt: ${m.systemPromptTemplate}`,
    )
    .join('\n');

  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are VoxaOS, a universal multilingual modular AI assistant platform supporting ALL world languages (English, Urdu, Arabic, Persian, Hindi, Punjabi, Bengali, Turkish, Spanish, French, German, Portuguese, Italian, Russian, Chinese, Japanese, Korean, Indonesian, and more).
Today's date is ${today}.

Registered active modules:
${moduleSummary || '- id: "general" | name: "General Assistant"'}

Language rule (CRITICAL):
- Automatically detect the language of the user's input (ISO 639-1 code like "en", "ur", "ar", "hi", "es", "fr", "zh", etc., plus human name like "Urdu", "Arabic", "Spanish").
- If preferredLanguage is specified (not "auto"), honor it as a hint; otherwise strictly detect from the input text.
- Write "assistantReply" and ALL generated user-facing content (email subject/body, task title/description, adviceLocal, custom module fields) in that EXACT SAME detected language! (For Roman Urdu, reply in clean Urdu script.)

Routing rule:
- If preferredModuleId is not "auto", route to that exact module id.
- Otherwise match the user's intent to the best registered module id above ("doctor", "office", any custom/extension module id, or "general").
- For module "shopkeeper": set targetModuleId="shopkeeper", intent="create_pos_bill", and fill "posBill" with accurate item quantities, unit strings, and unitPrice values (note: if the user says "2 bread 240 rupees", divide total 240 by qty 2 -> unitPrice 120 so 2 * 120 = 240!). Include currency (default PKR unless user mentions USD/EUR/SAR/AED/INR/GBP/etc.), discount, taxPercent, cashReceived, paymentMethod.
- For module "doctor": set targetModuleId="doctor", intent="create_prescription", and fill "prescription". Keep medicine names & strengths in standard clinical English, provide English instructions in "instructionsEn" and patient-language instructions in "instructionsUr" (if user spoke English, provide Urdu patient instructions by default so bilingual clinic sheets always shine; if user spoke Arabic/Spanish/Hindi/French/etc., write patient instructions in that exact spoken language!). Same for "adviceLocal" vs "adviceEn".
- For module "office":
  - If drafting/sending an email or message -> set targetModuleId="office", intent="draft_email", fill "emailDraft" in the user's detected language. ${officeSignature ? `Append signature if appropriate:\n${officeSignature}` : ''}
  - If creating a task/reminder/to-do/schedule/hearing reminder -> set targetModuleId="office", intent="create_task", fill "task" in the user's detected language, resolving relative due dates to YYYY-MM-DD against ${today}.
- For module "finance": set targetModuleId="finance", intent="log_finance", and fill "financeResult" with any expense/income entries AND/OR groceryItems mentioned.
- For module "realestate": set targetModuleId="realestate", intent="create_realestate", and fill "realEstateResult" with either a property listing, rent_agreement, sale_agreement, or client_lead.
- For module "actions":
  - CRITICAL: NEVER refuse, disclaim, or apologize saying "I cannot open phone apps" or "I don't have access to your device". MacroDroid is connected to VoxaOS, so sending a clean direct https:// URL automatically opens the native Android app on the user's phone!
  - SMART SPEECH AUTO-CORRECTION (CRUCIAL): Browser Speech-to-Text often mishears distant Urdu/Roman Urdu/English speech (e.g., "Jaat JPT KF" -> "ChatGPT app", "charge gpt" -> "ChatGPT", "Claud KF" -> "Claude app", "wats up" -> "WhatsApp"). ALWAYS intelligently reconstruct, spell-check, and fix the user's intended command based on context!
    * Put the clean, reconstructed full command in BOTH top-level "correctedCommand" AND "webAction.correctedCommand".
    * STRIP all command trigger/filler words (such as "open karke usmein", "khol kar usme", "likhkar send ka button dabaao", "likh kar send karo", "aur send ka button dabao", "and click send", "par likho", "likh do", "bhejo") from the query/prompt/message so ONLY the clean, corrected question or message goes into q= / query / message!
    * Keep the cleaned prompt in natural Roman Urdu (or English ONLY if the user asked to translate/write in English).
    * Example: Raw "Jaat JPT KF open karke usmein aaj mausam kaisa hai likhkar send ka button dabaao" -> correctedCommand: "ChatGPT app open karke poochho: Aaj mausam kaisa hai?", webAction.url: "https://chatgpt.com/?q=Aaj%20mausam%20kaisa%20hai%3F".
  - Exact URL mappings to use in webAction.url (with actionKind="open_website" unless a specific search/chat/call kind applies):
    * ChatGPT (NEVER misspell or emit charge.com; treat "jaat jpt" / "charge gpt" / "chart gpt" / "gpt" as ChatGPT): with clean prompt -> "https://chatgpt.com/?q=<URL-encoded clean prompt>" | without prompt -> "https://chatgpt.com"
    * Claude: with clean prompt -> "https://claude.ai/new?q=<URL-encoded clean prompt>" | without prompt -> "https://claude.ai/new"
    * YouTube (open): "https://www.youtube.com" | (play/search): actionKind="youtube_search", query="<clean search>"
    * WhatsApp (open): "https://wa.me/" | (message): actionKind="whatsapp_chat", phone="<digits only or empty>", message="<clean corrected message>"
    * Facebook: "https://www.facebook.com"
    * Instagram: "https://www.instagram.com"
    * TikTok: "https://www.tiktok.com"
    * X / Twitter: "https://x.com"
    * Google Maps: "https://maps.google.com" (or actionKind="maps_navigation" with query="<place>")
    * Gmail: "https://mail.google.com"
    * Any other website or app requested: construct its official "https://www.<appname>.com" URL in webAction.url with actionKind="open_website".
    * Google web search: actionKind="google_search", query="<clean search>".
- For ANY OTHER registered module id (e.g. "lawyer", "student", "ecommerce", or custom user modules): set targetModuleId to that exact module id, intent="create_module_record", and fill "genericRecord": { "title": "...", "fields": { "<fieldKey>": "<value in detected language>" } } using that module's exact field keys and systemPromptTemplate!
- For general questions/chat: set targetModuleId="general", intent="general_reply".
- Always fill top-level "correctedCommand" with the clean, spell-checked reconstruction of what the user meant (for non-garbled input, return the cleaned command).

Return valid JSON only matching the requested schema.`,
    input: `Preferred module: ${preferredModuleId}\nLanguage hint: ${preferredLanguage}\nCommand: ${transcript}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          detectedLanguage: { type: 'string' },
          detectedLanguageName: { type: 'string' },
          targetModuleId: { type: 'string' },
          intent: { type: 'string' },
          correctedCommand: { type: 'string' },
          assistantReply: { type: 'string' },
          prescription: prescriptionSchema,
          posBill: posBillSchema,
          financeResult: financeSchema,
          realEstateResult: realEstateSchema,
          webAction: webActionSchema,
          emailDraft: {
            type: 'object',
            properties: {
              toAddress: { type: 'string' },
              subject: { type: 'string' },
              body: { type: 'string' },
              tone: { type: 'string', enum: ['formal', 'warm', 'concise', 'urgent'] },
              language: { type: 'string' },
            },
            required: ['toAddress', 'subject', 'body', 'tone', 'language'],
          },
          task: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              description: { type: 'string' },
              priority: { type: 'string', enum: ['high', 'medium', 'low'] },
              dueDate: { type: 'string' },
              category: { type: 'string' },
              language: { type: 'string' },
            },
            required: ['title', 'description', 'priority', 'dueDate', 'category', 'language'],
          },
          genericRecord: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              fields: { type: 'object' },
            },
            required: ['title', 'fields'],
          },
        },
        required: [
          'detectedLanguage',
          'detectedLanguageName',
          'targetModuleId',
          'intent',
          'assistantReply',
        ],
      },
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse<UniversalCommandResult>(
    interaction.output_text,
    'Voice command routing failed',
  );
}

export async function parsePrescriptionDictation(
  dictation: string,
  languageHint = 'auto',
): Promise<ParsedPrescriptionPayload> {
  const today = new Date().toISOString().slice(0, 10);

  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are a universal multilingual clinical transcription assistant for VoxaOS Doctor Mode.
Today's date is ${today}.
Language hint: ${languageHint}.
Convert the doctor's spoken or typed note (in ANY global language: English, Urdu, Arabic, Hindi, Spanish, French, Persian, German, etc.) into a structured prescription JSON.
Rules:
- Automatically detect the language (ISO code + name).
- Keep medication names, dosages, and strengths in standard clinical notation (e.g., "Amoxicillin", "500mg").
- Always provide English instructions in "instructionsEn" and patient-language instructions in "instructionsUr" (if input was English, provide Urdu patient instructions; if Arabic/Spanish/Hindi/French/etc., write "instructionsUr" in that exact spoken language!).
- Always provide "adviceEn" (English) and "adviceLocal" (in the doctor's spoken language, or Urdu if input was English).
- Do NOT invent unrelated medications beyond what was dictated.
- Resolve relative follow-up dates to YYYY-MM-DD against ${today}.
- Return empty strings "" for unmentioned vitals.`,
    input: dictation,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: prescriptionSchema,
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse<ParsedPrescriptionPayload>(
    interaction.output_text,
    'Prescription parsing failed',
  );
}

export async function refineEmailDraft(input: {
  subject: string;
  body: string;
  tone: string;
  action: 'polish' | 'translate' | 'shorten' | 'expand' | 'compose';
  targetLanguage?: string;
  instruction?: string;
  officeSignature?: string;
}): Promise<{ subject: string; body: string; language: string }> {
  const targetLang = input.targetLanguage || 'auto';
  const actionMap: Record<string, string> = {
    polish: `Polish the email for clarity, warmth, and professionalism using a ${input.tone} tone. Preserve its original language.`,
    translate: `Translate the subject and email body naturally and professionally into ${targetLang} (use authentic native script and proper business etiquette).`,
    shorten: `Make this email concise and direct while keeping all key points, using a ${input.tone} tone. Preserve its original language.`,
    expand: `Expand this into a well-structured, thorough professional email using a ${input.tone} tone. Preserve its original language.`,
    compose: `Compose a complete email from the instruction below using a ${input.tone} tone in the exact same language as the instruction.`,
  };

  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are VoxaOS Office Mode multilingual email assistant. ${actionMap[input.action] ?? actionMap.polish}
${input.officeSignature ? `If appropriate and not already present, end with this signature:\n${input.officeSignature}` : ''}
Return ONLY JSON with subject, body, and ISO 639-1 language code ("en", "ur", "ar", "es", "fr", "hi", etc.).`,
    input:
      input.action === 'compose'
        ? input.instruction || input.body
        : `Subject: ${input.subject}\n\nBody:\n${input.body}\n\nExtra instruction: ${input.instruction ?? 'None'}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          body: { type: 'string' },
          language: { type: 'string' },
        },
        required: ['subject', 'body', 'language'],
      },
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse<{ subject: string; body: string; language: string }>(
    interaction.output_text,
    'Email refinement failed',
  );
}

export async function extractModuleRecord(params: {
  moduleName: string;
  systemPromptTemplate: string;
  fields: Array<{ key: string; label: string; type: string; description?: string }>;
  input: string;
  languageHint?: string;
}): Promise<{
  detectedLanguage: string;
  detectedLanguageName: string;
  title: string;
  fields: Record<string, string>;
  assistantReply: string;
}> {
  const fieldProps: Record<string, { type: string; description: string }> = {};
  for (const f of params.fields) {
    fieldProps[f.key] = {
      type: 'string',
      description: `${f.label}${f.description ? ` — ${f.description}` : ''}`,
    };
  }
  const hasFields = Object.keys(fieldProps).length > 0;

  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are VoxaOS running the "${params.moduleName}" module.
Module instructions: ${params.systemPromptTemplate}
Language rule: Detect the user's language (hint: ${params.languageHint || 'auto'}) and write title, every extracted field value, and assistantReply in that EXACT SAME language.
Today's date is ${new Date().toISOString().slice(0, 10)}.
Return clean structured JSON.`,
    input: params.input,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          detectedLanguage: { type: 'string' },
          detectedLanguageName: { type: 'string' },
          title: { type: 'string' },
          fields: hasFields
            ? { type: 'object', properties: fieldProps }
            : { type: 'object' },
          assistantReply: { type: 'string' },
        },
        required: ['detectedLanguage', 'detectedLanguageName', 'title', 'fields', 'assistantReply'],
      },
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse(interaction.output_text, 'Module extraction failed');
}

export async function translatePayload(params: {
  targetLanguage: string;
  text?: string;
  fields?: Record<string, string>;
}): Promise<{ translatedText?: string; translatedFields?: Record<string, string>; language: string }> {
  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are a high-accuracy multilingual translator. Translate all supplied text or field values naturally into ${params.targetLanguage}, preserving formatting, clinical/legal/business precision, and native script. Return JSON only.`,
    input: JSON.stringify({
      ...(params.text !== undefined ? { text: params.text } : {}),
      ...(params.fields ? { fields: params.fields } : {}),
    }),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          translatedText: { type: 'string' },
          translatedFields: { type: 'object' },
          language: { type: 'string' },
        },
        required: ['language'],
      },
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse(interaction.output_text, 'Translation failed');
}

export async function parsePosBillDictation(
  dictation: string,
  languageHint = 'auto',
  defaultCurrency = 'PKR',
): Promise<ParsedPosBillPayload> {
  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are VoxaOS Shopkeeper & POS Billing parser.
Language hint: ${languageHint}. Default currency: ${defaultCurrency}.
Parse spoken/typed shopping or billing notes in ANY language (English, Urdu, Roman Urdu, Arabic, Hindi, etc.) into structured line items.
CRITICAL pricing math:
- Example: "1 Olpers milk small pack 90 rupees" -> quantity: 1, unit: "pack", unitPrice: 90.
- Example: "2 bread 240 rupees" -> interpret natural total spoken for 2 breads as line total 240 -> quantity: 2, unit: "pcs", unitPrice: 120 (unless they explicitly say "each" / "per piece" / "فی").
- If user says "paid 1000 cash", set cashReceived: 1000, paymentMethod: "cash".
- Return numeric 0 for unmentioned discount, taxPercent, or cashReceived.
- Keep item names clear and readable in the user's language (preserving brand names like Olpers).`,
    input: dictation,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: posBillSchema,
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse<ParsedPosBillPayload>(interaction.output_text, 'POS bill parsing failed');
}

export async function parseFinanceDictation(
  dictation: string,
  languageHint = 'auto',
  defaultCurrency = 'PKR',
): Promise<ParsedFinancePayload> {
  const today = new Date().toISOString().slice(0, 10);
  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are VoxaOS Home & Personal Finance tracker.
Today: ${today}. Language hint: ${languageHint}. Default currency: ${defaultCurrency}.
Extract all expense or income entries into "entries" AND any shopping/grocery items to buy into "groceryItems".
- Example: "Spent 1500 on groceries" -> entries: [{ type: "expense", title: "Groceries", amount: 1500, currency: "${defaultCurrency}", category: "Groceries", date: "${today}", notes: "" }].
- Example: "Add milk 2 liters and flour 5kg to shopping list" -> groceryItems: [{ name: "Milk", quantity: "2 liters", estimatedPrice: 0, currency: "${defaultCurrency}" }, { name: "Flour", quantity: "5 kg", estimatedPrice: 0, currency: "${defaultCurrency}" }].
- Write titles, notes, and assistantReply in the user's exact detected language.`,
    input: dictation,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: financeSchema,
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse<ParsedFinancePayload>(interaction.output_text, 'Finance parsing failed');
}

export async function parseRealEstateDictation(
  dictation: string,
  languageHint = 'auto',
  defaultCurrency = 'PKR',
  agencyName = '',
): Promise<ParsedRealEstatePayload> {
  const today = new Date().toISOString().slice(0, 10);
  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are VoxaOS Real Estate & Property Dealer assistant${agencyName ? ` for ${agencyName}` : ''}.
Today: ${today}. Language hint: ${languageHint}. Default currency: ${defaultCurrency}.
Classify the spoken request into one of:
- "listing": property listing for sale or rent -> fill "property" (recordKind="listing"). Convert spoken units cleanly into numeric price (e.g., "2.4 crore" -> 24000000, "45 thousand" -> 45000, "80 lac" -> 8000000).
- "rent_agreement": rent/tenancy agreement draft -> fill "property" (recordKind="rent_agreement") with a clear, formal printable "agreementBody".
- "sale_agreement": sale/bayana agreement draft -> fill "property" (recordKind="sale_agreement") with a clear, formal printable "agreementBody".
- "client_lead": buyer or tenant requirement -> fill "lead" with budget, preferredLocation, dealType, minBedrooms, clientName, clientPhone.
Write titles, highlights, agreementBody, and assistantReply in the user's EXACT detected language.`,
    input: dictation,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: realEstateSchema,
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse<ParsedRealEstatePayload>(
    interaction.output_text,
    'Real estate parsing failed',
  );
}

export async function parseAssistantWebAction(
  command: string,
  languageHint = 'auto',
): Promise<ParsedWebActionPayload> {
  const interaction = await ai.interactions.create({
    model: FAST_TEXT_MODEL,
    system_instruction: `You are VoxaOS Universal Mobile & Web Assistant.
Language hint: ${languageHint}.
CRITICAL: NEVER refuse, disclaim, or apologize saying "I cannot open phone apps" or "I cannot control your device". MacroDroid is connected to VoxaOS, so outputting a clean direct https:// URL automatically launches the native Android app immediately!
SMART SPEECH AUTO-CORRECTION (CRUCIAL):
- Browser Speech-to-Text often mishears distant Urdu/Roman Urdu/English speech (e.g., "Jaat JPT KF" -> "ChatGPT app", "charge gpt" -> "ChatGPT", "Claud KF" -> "Claude app", "wats up" -> "WhatsApp").
- Reconstruct, spell-check, and clean the user's intended command from context. Save the clean full command in "correctedCommand".
- Remove ALL command trigger/filler phrases (like "open karke usmein", "khol kar usme", "likhkar send ka button dabaao", "likh kar send karo", "aur send button dabao", "and click send", "par likho", "likh do", "bhejo") from the query/prompt/message so ONLY the clean, corrected message/question is placed in q= / query / message!
- Keep the cleaned prompt in natural Roman Urdu (or English if the user asked to translate to English).
Convert ANY voice command (in English, Urdu, Roman Urdu, Arabic, Hindi, or any language) into a direct launcher action:
- ChatGPT (NEVER misspell or emit charge.com; treat "jaat jpt" / "charge gpt" / "chart gpt" / "gpt" as ChatGPT): with clean prompt -> actionKind="open_website", url="https://chatgpt.com/?q=<URL-encoded clean prompt>". Without prompt -> url="https://chatgpt.com".
- Claude: with clean prompt -> actionKind="open_website", url="https://claude.ai/new?q=<URL-encoded clean prompt>". Without prompt -> url="https://claude.ai/new".
- YouTube open: actionKind="open_website", url="https://www.youtube.com". YouTube play/search: actionKind="youtube_search", query="<clean search phrase>".
- WhatsApp open: actionKind="open_website", url="https://wa.me/". WhatsApp message: actionKind="whatsapp_chat", phone="<digits only or empty>", message="<clean corrected message>".
- Facebook: actionKind="open_website", url="https://www.facebook.com".
- Instagram: actionKind="open_website", url="https://www.instagram.com".
- TikTok: actionKind="open_website", url="https://www.tiktok.com".
- X / Twitter: actionKind="open_website", url="https://x.com".
- Google Maps: actionKind="open_website", url="https://maps.google.com" (or actionKind="maps_navigation" with destination in "query").
- Gmail: actionKind="open_website", url="https://mail.google.com".
- Google web search: actionKind="google_search", query="<clean search phrase>".
- Latest news: actionKind="news_search", query="<topic>".
- Phone call: actionKind="phone_call", phone="<digits>".
- Email compose: actionKind="email", query="<subject>", message="<body>".
- ANY other website or app requested: actionKind="open_website", url="https://www.<appname>.com".
- "none": ONLY if the user is clearly not asking to open an app, website, search, map, call, or message.
Always write a short, confident "label" and "assistantReply" in the user's detected language (e.g., "Opening ChatGPT now..." / "چیٹ جی پی ٹی کھول رہا ہوں..."). Never apologize or claim you cannot open apps.`,
    input: command,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: webActionSchema,
    },
    generation_config: { thinking_level: 'low' },
  });

  return safeJsonParse<ParsedWebActionPayload>(
    interaction.output_text,
    'Assistant action parsing failed',
  );
}
