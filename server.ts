import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createEmailDraft,
  createPrescription,
  createTask,
  deleteEmailDraft,
  deletePrescription,
  deleteTask,
  deleteVoiceCommand,
  getDashboardSummary,
  getOrCreateSettings,
  getOrCreateUser,
  listEmailDrafts,
  listPrescriptions,
  listTasks,
  listVoiceCommands,
  updateEmailDraft,
  updatePrescription,
  updateSettings,
  updateTask,
} from './src/db/repository.ts';
import {
  extractModuleRecord,
  parseAssistantWebAction,
  parseFinanceDictation,
  parsePosBillDictation,
  parsePrescriptionDictation,
  parseRealEstateDictation,
  processUniversalCommand,
  refineEmailDraft,
  synthesizeSpeechBase64,
  transcribeAudioBase64,
  translatePayload,
} from './src/lib/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '20mb' }));

async function syncUserFromRequest(req: AuthRequest) {
  const token = req.user!;
  return getOrCreateUser(
    token.uid,
    token.email ?? '',
    typeof token.name === 'string' ? token.name : '',
    typeof token.picture === 'string' ? token.picture : '',
  );
}

function parseId(raw: string): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function handleApiError(res: Response, label: string, error: unknown) {
  console.error(`API Error [${label}]:`, error);
  const rawMessage =
    error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  if (rawMessage.includes('429') || rawMessage.toLowerCase().includes('rate limit')) {
    res.status(429).json({
      error: 'Gemini rate limit reached. Please wait a moment and try again.',
    });
    return;
  }
  if (rawMessage.includes('401') || rawMessage.includes('API key')) {
    res.status(401).json({
      error: 'Gemini API key is missing or invalid in Settings > Secrets.',
    });
    return;
  }
  res.status(500).json({ error: rawMessage });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

/* -------------------------------------------------------------------------- */
/* Fast, stateless, zero-DB universal AI routes (paired with local StorageService) */
/* -------------------------------------------------------------------------- */

app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
  try {
    const { audioBase64, mimeType, languageHint } = req.body ?? {};
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Audio recording data is required.' });
      return;
    }
    const cleanBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
    const transcript = await transcribeAudioBase64(
      cleanBase64,
      typeof mimeType === 'string' ? mimeType : 'audio/webm',
      typeof languageHint === 'string' ? languageHint : 'auto',
    );
    res.json({ transcript });
  } catch (error) {
    handleApiError(res, 'POST /api/ai/transcribe', error);
  }
});

app.post('/api/ai/tts', async (req: Request, res: Response) => {
  try {
    const { text, languageBcp47, voice } = req.body ?? {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech playback.' });
      return;
    }
    const audio = await synthesizeSpeechBase64(
      text.trim(),
      typeof languageBcp47 === 'string' ? languageBcp47 : 'en-US',
      typeof voice === 'string' ? voice : 'Kore',
    );
    res.json({ audioBase64: audio.data, mimeType: audio.mimeType });
  } catch (error) {
    handleApiError(res, 'POST /api/ai/tts', error);
  }
});

app.post('/api/ai/process', async (req: Request, res: Response) => {
  try {
    const { transcript, preferredModuleId, preferredLanguage, officeSignature, modules } =
      req.body ?? {};
    if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
      res.status(400).json({ error: 'Please provide a voice transcript or command.' });
      return;
    }
    const result = await processUniversalCommand({
      transcript: transcript.trim(),
      preferredModuleId: typeof preferredModuleId === 'string' ? preferredModuleId : 'auto',
      preferredLanguage: typeof preferredLanguage === 'string' ? preferredLanguage : 'auto',
      officeSignature: typeof officeSignature === 'string' ? officeSignature : '',
      modules: Array.isArray(modules) ? modules : [],
    });
    res.json({ result });
  } catch (error) {
    handleApiError(res, 'POST /api/ai/process', error);
  }
});

app.post('/api/ai/parse-prescription', async (req: Request, res: Response) => {
  try {
    const { dictation, languageHint } = req.body ?? {};
    if (!dictation || typeof dictation !== 'string' || !dictation.trim()) {
      res.status(400).json({ error: 'Please provide clinical dictation text.' });
      return;
    }
    const prescription = await parsePrescriptionDictation(
      dictation.trim(),
      typeof languageHint === 'string' ? languageHint : 'auto',
    );
    res.json({ prescription });
  } catch (error) {
    handleApiError(res, 'POST /api/ai/parse-prescription', error);
  }
});

app.post('/api/ai/refine-email', async (req: Request, res: Response) => {
  try {
    const {
      subject = '',
      body = '',
      tone = 'formal',
      action = 'polish',
      targetLanguage = 'auto',
      instruction = '',
      officeSignature = '',
    } = req.body ?? {};
    const validActions = ['polish', 'translate', 'shorten', 'expand', 'compose'];
    const safeAction = validActions.includes(action) ? action : 'polish';
    const refined = await refineEmailDraft({
      subject: String(subject),
      body: String(body),
      tone: String(tone),
      action: safeAction,
      targetLanguage: String(targetLanguage),
      instruction: String(instruction),
      officeSignature: String(officeSignature),
    });
    res.json(refined);
  } catch (error) {
    handleApiError(res, 'POST /api/ai/refine-email', error);
  }
});

app.post('/api/ai/extract-module', async (req: Request, res: Response) => {
  try {
    const { moduleName, systemPromptTemplate, fields, input, languageHint } = req.body ?? {};
    if (!input || typeof input !== 'string' || !input.trim()) {
      res.status(400).json({ error: 'Input command is required.' });
      return;
    }
    const extracted = await extractModuleRecord({
      moduleName: String(moduleName || 'Assistant Module'),
      systemPromptTemplate: String(systemPromptTemplate || ''),
      fields: Array.isArray(fields) ? fields : [],
      input: input.trim(),
      languageHint: typeof languageHint === 'string' ? languageHint : 'auto',
    });
    res.json(extracted);
  } catch (error) {
    handleApiError(res, 'POST /api/ai/extract-module', error);
  }
});

app.post('/api/ai/parse-pos-bill', async (req: Request, res: Response) => {
  try {
    const { dictation, languageHint, defaultCurrency } = req.body ?? {};
    if (!dictation || typeof dictation !== 'string' || !dictation.trim()) {
      res.status(400).json({ error: 'Please dictate or type the bill items.' });
      return;
    }
    const bill = await parsePosBillDictation(
      dictation.trim(),
      typeof languageHint === 'string' ? languageHint : 'auto',
      typeof defaultCurrency === 'string' ? defaultCurrency : 'PKR',
    );
    res.json({ bill });
  } catch (error) {
    handleApiError(res, 'POST /api/ai/parse-pos-bill', error);
  }
});

app.post('/api/ai/parse-finance', async (req: Request, res: Response) => {
  try {
    const { dictation, languageHint, defaultCurrency } = req.body ?? {};
    if (!dictation || typeof dictation !== 'string' || !dictation.trim()) {
      res.status(400).json({ error: 'Please dictate or type an expense, income, or grocery item.' });
      return;
    }
    const result = await parseFinanceDictation(
      dictation.trim(),
      typeof languageHint === 'string' ? languageHint : 'auto',
      typeof defaultCurrency === 'string' ? defaultCurrency : 'PKR',
    );
    res.json({ result });
  } catch (error) {
    handleApiError(res, 'POST /api/ai/parse-finance', error);
  }
});

app.post('/api/ai/parse-realestate', async (req: Request, res: Response) => {
  try {
    const { dictation, languageHint, defaultCurrency, agencyName } = req.body ?? {};
    if (!dictation || typeof dictation !== 'string' || !dictation.trim()) {
      res.status(400).json({ error: 'Please dictate property, agreement, or client details.' });
      return;
    }
    const result = await parseRealEstateDictation(
      dictation.trim(),
      typeof languageHint === 'string' ? languageHint : 'auto',
      typeof defaultCurrency === 'string' ? defaultCurrency : 'PKR',
      typeof agencyName === 'string' ? agencyName : '',
    );
    res.json({ result });
  } catch (error) {
    handleApiError(res, 'POST /api/ai/parse-realestate', error);
  }
});

app.post('/api/ai/parse-assistant-action', async (req: Request, res: Response) => {
  try {
    const { command, languageHint } = req.body ?? {};
    if (!command || typeof command !== 'string' || !command.trim()) {
      res.status(400).json({ error: 'Please provide a voice command.' });
      return;
    }
    const action = await parseAssistantWebAction(
      command.trim(),
      typeof languageHint === 'string' ? languageHint : 'auto',
    );
    res.json({ action });
  } catch (error) {
    handleApiError(res, 'POST /api/ai/parse-assistant-action', error);
  }
});

function isBlockedIpAddress(ip: string): boolean {
  const clean = ip.toLowerCase();
  if (clean.startsWith('::ffff:')) {
    return isBlockedIpAddress(clean.slice('::ffff:'.length));
  }
  const version = net.isIP(clean);
  if (version === 4) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true;
    }
    if (clean.startsWith('ff')) return true;
    return false;
  }
  return true;
}

const BLOCKED_HOSTNAMES = new Set(['localhost', 'metadata.google.internal', 'metadata.internal']);
const FORBIDDEN_HEADER_NAMES = new Set([
  'host',
  'cookie',
  'set-cookie',
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'upgrade',
]);

app.post('/api/webhooks/execute', async (req: Request, res: Response) => {
  try {
    const { url, method = 'POST', payload, headerName, headerValue } = req.body ?? {};
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'A valid HTTP or HTTPS webhook URL is required.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url.trim());
    } catch {
      res.status(400).json({ error: 'The webhook URL is not properly formatted.' });
      return;
    }

    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      res.status(400).json({ error: 'Only http:// and https:// webhook URLs are allowed.' });
      return;
    }

    const host = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
      res.status(400).json({ error: 'Private or local network addresses are not allowed for webhooks.' });
      return;
    }

    if (net.isIP(host)) {
      if (isBlockedIpAddress(host)) {
        res.status(400).json({ error: 'Private or local IP addresses are not allowed for webhooks.' });
        return;
      }
    } else {
      const records = await dns.lookup(host, { all: true });
      if (!records.length || records.some((r) => isBlockedIpAddress(r.address))) {
        res.status(400).json({ error: 'That webhook host resolves to a restricted network address.' });
        return;
      }
    }

    const safeMethod = ['POST', 'GET', 'PUT'].includes(String(method).toUpperCase())
      ? String(method).toUpperCase()
      : 'POST';

    const headers: Record<string, string> = {
      'User-Agent': 'VoxaOS-Webhook/1.0',
    };
    if (safeMethod !== 'GET') {
      headers['Content-Type'] = 'application/json';
    }
    if (typeof headerName === 'string' && headerName.trim() && typeof headerValue === 'string') {
      const hKey = headerName.trim();
      if (!FORBIDDEN_HEADER_NAMES.has(hKey.toLowerCase()) && /^[A-Za-z0-9-]+$/.test(hKey)) {
        headers[hKey] = headerValue;
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const upstream = await fetch(parsedUrl.toString(), {
        method: safeMethod,
        headers,
        body:
          safeMethod === 'GET'
            ? undefined
            : typeof payload === 'string'
              ? payload
              : JSON.stringify(payload ?? {}),
        redirect: 'manual',
        signal: controller.signal,
      });

      const rawText = await upstream.text().catch(() => '');
      res.status(200).json({
        ok: upstream.status >= 200 && upstream.status < 400,
        status: upstream.status,
        statusText: upstream.statusText,
        responsePreview: rawText.slice(0, 1800),
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      res.status(504).json({ error: 'Webhook timed out after 10 seconds.' });
      return;
    }
    handleApiError(res, 'POST /api/webhooks/execute', error);
  }
});

app.post('/api/ai/translate', async (req: Request, res: Response) => {
  try {
    const { targetLanguage, text, fields } = req.body ?? {};
    if (!targetLanguage || typeof targetLanguage !== 'string') {
      res.status(400).json({ error: 'Target language is required.' });
      return;
    }
    const translated = await translatePayload({
      targetLanguage,
      text: typeof text === 'string' ? text : undefined,
      fields: fields && typeof fields === 'object' ? fields : undefined,
    });
    res.json(translated);
  } catch (error) {
    handleApiError(res, 'POST /api/ai/translate', error);
  }
});

/* -------------------------------------------------------------------------- */
/* Optional Cloud PostgreSQL routes (ready when PostgresAdapter is enabled)   */
/* -------------------------------------------------------------------------- */

app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const settings = await getOrCreateSettings(user.id, user.displayName);
    res.json({ user, settings });
  } catch (error) {
    handleApiError(res, 'GET /api/me', error);
  }
});

app.put('/api/settings', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const body = req.body ?? {};
    const patch = {
      ...(typeof body.defaultLanguage === 'string' ? { defaultLanguage: body.defaultLanguage } : {}),
      ...(typeof body.preferredVoice === 'string' ? { preferredVoice: body.preferredVoice } : {}),
      ...(typeof body.clinicName === 'string' ? { clinicName: body.clinicName.trim() } : {}),
      ...(typeof body.doctorName === 'string' ? { doctorName: body.doctorName.trim() } : {}),
      ...(typeof body.doctorCredentials === 'string' ? { doctorCredentials: body.doctorCredentials.trim() } : {}),
      ...(typeof body.licenseNumber === 'string' ? { licenseNumber: body.licenseNumber.trim() } : {}),
      ...(typeof body.clinicPhone === 'string' ? { clinicPhone: body.clinicPhone.trim() } : {}),
      ...(typeof body.clinicAddress === 'string' ? { clinicAddress: body.clinicAddress.trim() } : {}),
      ...(typeof body.officeSignature === 'string' ? { officeSignature: body.officeSignature } : {}),
    };
    const settings = await updateSettings(user.id, patch);
    res.json({ settings });
  } catch (error) {
    handleApiError(res, 'PUT /api/settings', error);
  }
});

app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const summary = await getDashboardSummary(user.id);
    res.json(summary);
  } catch (error) {
    handleApiError(res, 'GET /api/dashboard', error);
  }
});

app.get('/api/voice/commands', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const commands = await listVoiceCommands(user.id);
    res.json({ commands });
  } catch (error) {
    handleApiError(res, 'GET /api/voice/commands', error);
  }
});

app.delete('/api/voice/commands/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid command ID.' });
    const deleted = await deleteVoiceCommand(user.id, id);
    if (!deleted) return void res.status(404).json({ error: 'Command not found.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, 'DELETE /api/voice/commands/:id', error);
  }
});

app.get('/api/prescriptions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const rows = await listPrescriptions(user.id);
    res.json({ prescriptions: rows });
  } catch (error) {
    handleApiError(res, 'GET /api/prescriptions', error);
  }
});

app.post('/api/prescriptions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const b = req.body ?? {};
    if (!b.patientName || typeof b.patientName !== 'string' || !b.patientName.trim()) {
      return void res.status(400).json({ error: 'Patient name is required.' });
    }
    const row = await createPrescription(user.id, {
      patientName: b.patientName.trim(),
      patientAge: String(b.patientAge ?? '').trim(),
      patientGender: typeof b.patientGender === 'string' ? b.patientGender : 'Male',
      vitals: typeof b.vitals === 'object' && b.vitals ? b.vitals : {},
      complaint: String(b.complaint ?? '').trim(),
      diagnosis: String(b.diagnosis ?? '').trim(),
      medications: Array.isArray(b.medications) ? b.medications : [],
      adviceEn: String(b.adviceEn ?? '').trim(),
      adviceUr: String(b.adviceUr ?? '').trim(),
      followUpDate: String(b.followUpDate ?? '').trim(),
      rawDictation: String(b.rawDictation ?? ''),
      status: typeof b.status === 'string' ? b.status : 'issued',
    });
    res.status(201).json({ prescription: row });
  } catch (error) {
    handleApiError(res, 'POST /api/prescriptions', error);
  }
});

app.put('/api/prescriptions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid prescription ID.' });
    const b = req.body ?? {};
    const row = await updatePrescription(user.id, id, b);
    if (!row) return void res.status(404).json({ error: 'Prescription not found.' });
    res.json({ prescription: row });
  } catch (error) {
    handleApiError(res, 'PUT /api/prescriptions/:id', error);
  }
});

app.delete('/api/prescriptions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid prescription ID.' });
    const deleted = await deletePrescription(user.id, id);
    if (!deleted) return void res.status(404).json({ error: 'Prescription not found.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, 'DELETE /api/prescriptions/:id', error);
  }
});

app.get('/api/emails', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const rows = await listEmailDrafts(user.id);
    res.json({ emails: rows });
  } catch (error) {
    handleApiError(res, 'GET /api/emails', error);
  }
});

app.post('/api/emails', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const b = req.body ?? {};
    if (!b.subject || typeof b.subject !== 'string' || !b.subject.trim()) {
      return void res.status(400).json({ error: 'Email subject is required.' });
    }
    const row = await createEmailDraft(user.id, {
      toAddress: String(b.toAddress ?? '').trim(),
      ccAddress: String(b.ccAddress ?? '').trim(),
      subject: b.subject.trim(),
      body: String(b.body ?? ''),
      tone: typeof b.tone === 'string' ? b.tone : 'formal',
      language: typeof b.language === 'string' ? b.language : 'en',
      status: typeof b.status === 'string' ? b.status : 'draft',
      rawDictation: String(b.rawDictation ?? ''),
    });
    res.status(201).json({ email: row });
  } catch (error) {
    handleApiError(res, 'POST /api/emails', error);
  }
});

app.put('/api/emails/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid email draft ID.' });
    const row = await updateEmailDraft(user.id, id, req.body ?? {});
    if (!row) return void res.status(404).json({ error: 'Email draft not found.' });
    res.json({ email: row });
  } catch (error) {
    handleApiError(res, 'PUT /api/emails/:id', error);
  }
});

app.delete('/api/emails/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid email draft ID.' });
    const deleted = await deleteEmailDraft(user.id, id);
    if (!deleted) return void res.status(404).json({ error: 'Email draft not found.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, 'DELETE /api/emails/:id', error);
  }
});

app.get('/api/tasks', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const rows = await listTasks(user.id);
    res.json({ tasks: rows });
  } catch (error) {
    handleApiError(res, 'GET /api/tasks', error);
  }
});

app.post('/api/tasks', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const b = req.body ?? {};
    if (!b.title || typeof b.title !== 'string' || !b.title.trim()) {
      return void res.status(400).json({ error: 'Task title is required.' });
    }
    const row = await createTask(user.id, {
      title: b.title.trim(),
      description: String(b.description ?? '').trim(),
      priority: typeof b.priority === 'string' ? b.priority : 'medium',
      status: typeof b.status === 'string' ? b.status : 'todo',
      dueDate: String(b.dueDate ?? '').trim(),
      category: typeof b.category === 'string' ? b.category : 'office',
      language: typeof b.language === 'string' ? b.language : 'en',
    });
    res.status(201).json({ task: row });
  } catch (error) {
    handleApiError(res, 'POST /api/tasks', error);
  }
});

app.put('/api/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid task ID.' });
    const row = await updateTask(user.id, id, req.body ?? {});
    if (!row) return void res.status(404).json({ error: 'Task not found.' });
    res.json({ task: row });
  } catch (error) {
    handleApiError(res, 'PUT /api/tasks/:id', error);
  }
});

app.delete('/api/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await syncUserFromRequest(req);
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid task ID.' });
    const deleted = await deleteTask(user.id, id);
    if (!deleted) return void res.status(404).json({ error: 'Task not found.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, 'DELETE /api/tasks/:id', error);
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VoxaOS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start VoxaOS server:', error);
  process.exit(1);
});
