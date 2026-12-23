import { useEffect, useMemo, useState } from 'react';
import {
  FilePlus2,
  Languages,
  Loader2,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VoiceComposer } from './VoiceComposer.tsx';
import { OutputActionBar } from './OutputActionBar.tsx';
import { aiParsePrescription, aiTranslate } from '../lib/aiClient.ts';
import { speakTextWithGemini, stopActiveAudio } from '../lib/audio.ts';
import {
  TRANSLATION_TARGET_LANGUAGES,
  detectTextDirection,
  getLanguageLabel,
  getScriptFontClass,
} from '../lib/languages.ts';
import { formatPrescriptionText } from '../lib/shareUtils.ts';
import { doctorModule } from '../modules/builtin/doctorModule.ts';
import type {
  LanguageOption,
  MedicationItem,
  PatientVitals,
  PrescriptionRecord,
  UserSettings,
} from '../types.ts';

interface DoctorModeViewProps {
  prescriptions: PrescriptionRecord[];
  settings: UserSettings;
  language: LanguageOption;
  selectedId?: string | null;
  onLanguageChange: (lang: LanguageOption) => void;
  onSavePrescription: (
    payload: Omit<PrescriptionRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<PrescriptionRecord>;
  onDeletePrescription: (id: string) => Promise<void>;
  onOpenSettings: () => void;
}

interface DraftRx {
  id?: string;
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
  language: string;
}

function makeRxSerial(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RX-${y}${m}${d}-${rand}`;
}

function emptyDraft(): DraftRx {
  return {
    rxNumber: makeRxSerial(),
    patientName: '',
    patientAge: '',
    patientGender: 'Male',
    vitals: { bp: '', temp: '', pulse: '', weight: '' },
    complaint: '',
    diagnosis: '',
    medications: [
      {
        name: '',
        dosage: '',
        frequency: '1+0+1 (BD)',
        duration: '5 days',
        instructionsEn: 'After meal',
        instructionsUr: 'کھانے کے بعد',
      },
    ],
    adviceEn: '',
    adviceUr: '',
    followUpDate: '',
    rawDictation: '',
    language: 'ur',
  };
}

export function DoctorModeView({
  prescriptions,
  settings,
  language,
  selectedId,
  onLanguageChange,
  onSavePrescription,
  onDeletePrescription,
  onOpenSettings,
}: DoctorModeViewProps) {
  const [draft, setDraft] = useState<DraftRx>(emptyDraft);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [translateTarget, setTranslateTarget] = useState(settings.targetTranslateLanguage || 'ur');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showLocalNotes, setShowLocalNotes] = useState(true);

  useEffect(() => {
    if (!selectedId) return;
    const found = prescriptions.find((p) => p.id === selectedId);
    if (found) loadPrescription(found);
  }, [selectedId, prescriptions]);

  const loadPrescription = (rx: PrescriptionRecord) => {
    setDraft({
      id: rx.id,
      rxNumber: rx.rxNumber,
      patientName: rx.patientName,
      patientAge: rx.patientAge,
      patientGender: rx.patientGender,
      vitals: rx.vitals ?? {},
      complaint: rx.complaint,
      diagnosis: rx.diagnosis,
      medications: rx.medications?.length ? rx.medications : [],
      adviceEn: rx.adviceEn,
      adviceUr: rx.adviceUr,
      followUpDate: rx.followUpDate,
      rawDictation: rx.rawDictation,
      language: rx.language || 'ur',
    });
    setFeedback(null);
  };

  const handleDictate = async (dictation: string) => {
    setIsParsing(true);
    setFeedback(null);
    try {
      const { prescription: parsed } = await aiParsePrescription(dictation, language);
      setDraft((prev) => ({
        ...prev,
        id: undefined,
        rxNumber: makeRxSerial(),
        patientName: parsed.patientName || prev.patientName,
        patientAge: parsed.patientAge || prev.patientAge,
        patientGender: parsed.patientGender || prev.patientGender,
        vitals: parsed.vitals ?? prev.vitals,
        complaint: parsed.complaint || '',
        diagnosis: parsed.diagnosis || '',
        medications:
          Array.isArray(parsed.medications) && parsed.medications.length > 0
            ? parsed.medications
            : prev.medications,
        adviceEn: parsed.adviceEn || '',
        adviceUr: parsed.adviceLocal || '',
        followUpDate: parsed.followUpDate || '',
        rawDictation: dictation,
        language: parsed.detectedLanguage === 'en' ? 'ur' : parsed.detectedLanguage || 'ur',
      }));
      setFeedback({
        type: 'ok',
        text: `Prescription generated (detected: ${parsed.detectedLanguageName || 'Auto'}). Review and save or export PDF.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Parsing failed.' });
      throw err;
    } finally {
      setIsParsing(false);
    }
  };

  const handleTranslateInstructions = async () => {
    if (!draft.adviceEn.trim() && !draft.medications.some((m) => m.instructionsEn.trim())) {
      setFeedback({ type: 'err', text: 'Enter English advice or instructions first.' });
      return;
    }
    setIsTranslating(true);
    setFeedback(null);
    try {
      const targetName = getLanguageLabel(translateTarget);
      const fieldsPayload: Record<string, string> = { advice: draft.adviceEn || draft.adviceUr };
      draft.medications.forEach((m, i) => {
        fieldsPayload[`med_${i}`] = m.instructionsEn || m.instructionsUr;
      });
      const res = await aiTranslate({ targetLanguage: targetName, fields: fieldsPayload });
      if (res.translatedFields) {
        setDraft((prev) => ({
          ...prev,
          adviceUr: res.translatedFields?.advice ?? prev.adviceUr,
          language: translateTarget,
          medications: prev.medications.map((m, i) => ({
            ...m,
            instructionsUr: res.translatedFields?.[`med_${i}`] ?? m.instructionsUr,
          })),
        }));
      }
      setFeedback({ type: 'ok', text: `Translated patient notes to ${targetName}.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Translation failed.' });
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSave = async (): Promise<PrescriptionRecord | null> => {
    if (!draft.patientName.trim()) {
      setFeedback({ type: 'err', text: 'Please enter the patient name before saving.' });
      return null;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      const saved = await onSavePrescription({
        id: draft.id,
        rxNumber: draft.rxNumber,
        patientName: draft.patientName.trim(),
        patientAge: draft.patientAge.trim(),
        patientGender: draft.patientGender,
        vitals: draft.vitals,
        complaint: draft.complaint,
        diagnosis: draft.diagnosis,
        medications: draft.medications.filter((m) => m.name.trim()),
        adviceEn: draft.adviceEn,
        adviceUr: draft.adviceUr,
        followUpDate: draft.followUpDate,
        rawDictation: draft.rawDictation,
        language: draft.language,
        status: 'issued',
      });
      setDraft((prev) => ({ ...prev, id: saved.id, rxNumber: saved.rxNumber }));
      setFeedback({ type: 'ok', text: `Saved ${saved.rxNumber} locally.` });
      return saved;
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrintPdf = async () => {
    if (!draft.id && draft.patientName.trim()) {
      await handleSave();
    }
    window.print();
  };

  const handleDelete = async (id: string) => {
    await onDeletePrescription(id);
    if (draft.id === id) setDraft(emptyDraft());
    setFeedback({ type: 'ok', text: 'Prescription removed.' });
  };

  const handleSpeakInstructions = async () => {
    if (isSpeaking) {
      stopActiveAudio();
      setIsSpeaking(false);
      return;
    }
    const useLocal = showLocalNotes && Boolean(draft.adviceUr.trim());
    const spoken = useLocal
      ? draft.adviceUr
      : `Prescription for ${draft.patientName || 'patient'}. ${draft.medications
          .filter((m) => m.name)
          .map((m) => `${m.name} ${m.dosage}, ${m.frequency} for ${m.duration}`)
          .join('. ')}. ${draft.adviceEn}`;
    if (!spoken.trim()) return;
    setIsSpeaking(true);
    try {
      await speakTextWithGemini(spoken, useLocal ? draft.language : 'en', settings.preferredVoice);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Speech failed.' });
    } finally {
      setIsSpeaking(false);
    }
  };

  const updateMed = (index: number, patch: Partial<MedicationItem>) => {
    setDraft((prev) => ({
      ...prev,
      medications: prev.medications.map((m, i) => (i === index ? { ...m, ...patch } : m)),
    }));
  };

  const addMed = () => {
    setDraft((prev) => ({
      ...prev,
      medications: [
        ...prev.medications,
        {
          name: '',
          dosage: '',
          frequency: '1+0+1 (BD)',
          duration: '5 days',
          instructionsEn: 'After meal',
          instructionsUr: 'کھانے کے بعد',
        },
      ],
    }));
  };

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return prescriptions;
    return prescriptions.filter(
      (p) =>
        p.patientName.toLowerCase().includes(q) ||
        p.rxNumber.toLowerCase().includes(q) ||
        p.diagnosis.toLowerCase().includes(q),
    );
  }, [prescriptions, searchQuery]);

  const localDir = detectTextDirection(draft.adviceUr, draft.language);
  const localFont = getScriptFontClass(draft.adviceUr, draft.language);

  return (
    <div className="space-y-8">
      <section className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
              Doctor Mode — Multilingual PDF Rx
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#8B97A6] mt-1">
              Dictate patient notes in any language. Patient instructions can be translated to any target language for A4 PDF export.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] cursor-pointer whitespace-nowrap"
            >
              Clinic Letterhead
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(emptyDraft());
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>New Rx</span>
            </button>
          </div>
        </div>

        <VoiceComposer
          compact
          placeholder="Dictate patient name, age, symptoms, medicines, and follow-up in any language..."
          submitLabel="Generate Rx"
          language={language}
          onLanguageChange={onLanguageChange}
          onSubmit={handleDictate}
          isBusy={isParsing}
          examples={doctorModule.examplePrompts}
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

      <section className="grid xl:grid-cols-12 gap-8 items-start">
        <div className="no-print xl:col-span-6 rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-[#ECEFF3] dark:border-[#202731] pb-4">
            <h2 className="text-sm font-semibold">Prescription Details</h2>
            <span className="text-xs font-mono text-[#64748B] tabular-nums">{draft.rxNumber}</span>
          </div>

          <div className="grid sm:grid-cols-12 gap-4">
            <label className="sm:col-span-6 space-y-1.5 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Patient Name</span>
              <input
                type="text"
                value={draft.patientName}
                onChange={(e) => setDraft((p) => ({ ...p, patientName: e.target.value }))}
                placeholder="Patient full name"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
            </label>
            <label className="sm:col-span-3 space-y-1.5 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Age</span>
              <input
                type="text"
                value={draft.patientAge}
                onChange={(e) => setDraft((p) => ({ ...p, patientAge: e.target.value }))}
                placeholder="34 yrs"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
            </label>
            <label className="sm:col-span-3 space-y-1.5 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Gender</span>
              <select
                value={draft.patientGender}
                onChange={(e) => setDraft((p) => ({ ...p, patientGender: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(
              [
                { key: 'bp', label: 'BP', placeholder: '120/80' },
                { key: 'temp', label: 'Temp', placeholder: '98.6°F' },
                { key: 'pulse', label: 'Pulse', placeholder: '76 bpm' },
                { key: 'weight', label: 'Weight', placeholder: '70 kg' },
              ] as const
            ).map((v) => (
              <label key={v.key} className="space-y-1 block">
                <span className="text-xs text-[#64748B]">{v.label}</span>
                <input
                  type="text"
                  value={draft.vitals[v.key] ?? ''}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, vitals: { ...p.vitals, [v.key]: e.target.value } }))
                  }
                  placeholder={v.placeholder}
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </label>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Chief Complaint</span>
              <input
                type="text"
                value={draft.complaint}
                onChange={(e) => setDraft((p) => ({ ...p, complaint: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Diagnosis</span>
              <input
                type="text"
                value={draft.diagnosis}
                onChange={(e) => setDraft((p) => ({ ...p, diagnosis: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold">Medications (Rx)</h3>
              <button
                type="button"
                onClick={addMed}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Medicine</span>
              </button>
            </div>

            <div className="space-y-4">
              {draft.medications.map((med, idx) => (
                <div key={idx} className="pb-4 border-b border-[#ECEFF3] dark:border-[#202731] last:border-b-0 last:pb-0 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-[#64748B] w-5 tabular-nums">{idx + 1}.</span>
                    <input
                      type="text"
                      value={med.name}
                      onChange={(e) => updateMed(idx, { name: e.target.value })}
                      placeholder="Medicine name"
                      className="flex-1 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={med.dosage}
                      onChange={(e) => updateMed(idx, { dosage: e.target.value })}
                      placeholder="500mg"
                      className="w-24 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, medications: p.medications.filter((_, i) => i !== idx) }))
                      }
                      aria-label="Remove medicine"
                      className="p-1.5 text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 pl-7">
                    <input
                      type="text"
                      value={med.frequency}
                      onChange={(e) => updateMed(idx, { frequency: e.target.value })}
                      placeholder="1+0+1 (BD)"
                      className="rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={med.duration}
                      onChange={(e) => updateMed(idx, { duration: e.target.value })}
                      placeholder="5 days"
                      className="rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={med.instructionsEn}
                      onChange={(e) => updateMed(idx, { instructionsEn: e.target.value })}
                      placeholder="English note"
                      className="rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      dir={detectTextDirection(med.instructionsUr, draft.language)}
                      value={med.instructionsUr}
                      onChange={(e) => updateMed(idx, { instructionsUr: e.target.value })}
                      placeholder={`Patient note (${getLanguageLabel(draft.language)})`}
                      className={`rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-xs ${getScriptFontClass(
                        med.instructionsUr,
                        draft.language,
                      )}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                Clinical Advice (English)
              </span>
              <textarea
                rows={2}
                value={draft.adviceEn}
                onChange={(e) => setDraft((p) => ({ ...p, adviceEn: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm resize-none"
              />
            </label>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                  Patient Advice ({getLanguageLabel(draft.language)})
                </span>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Translate patient instructions target language"
                    value={translateTarget}
                    onChange={(e) => setTranslateTarget(e.target.value)}
                    className="px-2 py-1 text-xs rounded border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117]"
                  >
                    {TRANSLATION_TARGET_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isTranslating}
                    onClick={() => void handleTranslateInstructions()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
                  >
                    {isTranslating ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Languages className="w-3.5 h-3.5" />
                    )}
                    <span>Translate</span>
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                dir={localDir}
                value={draft.adviceUr}
                onChange={(e) => setDraft((p) => ({ ...p, adviceUr: e.target.value }))}
                className={`w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm resize-none ${localFont}`}
              />
            </div>

            <label className="space-y-1.5 block max-w-xs">
              <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">Follow-Up Date</span>
              <input
                type="date"
                value={draft.followUpDate}
                onChange={(e) => setDraft((p) => ({ ...p, followUpDate: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{draft.id ? 'Update Record' : 'Save Prescription'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePrintPdf()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-white dark:bg-[#1E2530] cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Export A4 PDF</span>
            </button>
            <button
              type="button"
              onClick={handleSpeakInstructions}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-[#526071] dark:text-[#8B97A6] hover:text-[#0F766E] cursor-pointer"
            >
              {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{isSpeaking ? 'Stop Audio' : 'Read Aloud'}</span>
            </button>
          </div>
          <div className="pt-2">
            <OutputActionBar
              compact
              onPrint={handlePrintPdf}
              printLabel="Print Rx"
              pdfLabel="Download PDF"
              shareText={formatPrescriptionText(
                {
                  ...draft,
                  id: draft.id || 'preview',
                  status: 'issued',
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                settings,
              )}
            />
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div className="xl:col-span-6 space-y-3">
          <div className="no-print flex items-center justify-between">
            <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
              Live A4 Print Preview
            </span>
            <button
              type="button"
              onClick={() => setShowLocalNotes((v) => !v)}
              className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
            >
              {showLocalNotes
                ? `Hide ${getLanguageLabel(draft.language)} Notes`
                : `Show ${getLanguageLabel(draft.language)} Notes`}
            </button>
          </div>

          <div
            id="printable-rx-sheet"
            className="print-only-root rounded-xl border border-[#D8DEE6] bg-white text-[#111827] p-8 md:p-10 min-h-[680px] flex flex-col justify-between shadow-xs"
          >
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-6 border-b-2 border-[#0F766E] pb-5">
                <div className="space-y-1">
                  <h2 className="text-xl font-bold tracking-tight text-[#0F766E]">
                    {settings.clinicName || 'Al-Shifa Medical Clinic'}
                  </h2>
                  <p className="text-sm font-semibold text-[#111827]">
                    {settings.doctorName || 'Dr. Attending Physician'}
                  </p>
                  <p className="text-xs text-[#475569]">
                    {settings.doctorCredentials || 'MBBS, FCPS'}
                    {settings.licenseNumber ? ` · Reg: ${settings.licenseNumber}` : ''}
                  </p>
                </div>
                <div className="text-right text-xs text-[#475569] space-y-1">
                  <p className="font-mono tabular-nums font-medium text-[#111827]">{draft.rxNumber}</p>
                  <p>{new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                  {settings.clinicPhone && <p className="tabular-nums">{settings.clinicPhone}</p>}
                  {settings.clinicAddress && <p className="max-w-[200px]">{settings.clinicAddress}</p>}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#E2E6EC] text-xs">
                <div className="sm:col-span-2">
                  <span className="text-[#64748B] block">Patient</span>
                  <span className="text-sm font-semibold text-[#111827]">{draft.patientName || '—'}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Age / Gender</span>
                  <span className="font-medium text-[#111827]">
                    {draft.patientAge || '—'} / {draft.patientGender}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Follow-Up</span>
                  <span className="font-mono tabular-nums font-medium text-[#111827]">
                    {draft.followUpDate || 'As needed'}
                  </span>
                </div>
              </div>

              {(draft.complaint || draft.diagnosis || draft.vitals.bp || draft.vitals.temp || draft.vitals.pulse || draft.vitals.weight) && (
                <div className="grid sm:grid-cols-2 gap-4 text-xs pb-4 border-b border-[#E2E6EC]">
                  <div className="space-y-1">
                    {draft.complaint && <p><strong className="text-[#475569]">Complaint:</strong> {draft.complaint}</p>}
                    {draft.diagnosis && <p><strong className="text-[#475569]">Diagnosis:</strong> {draft.diagnosis}</p>}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums text-[#334155]">
                    {draft.vitals.bp && <span>BP: {draft.vitals.bp}</span>}
                    {draft.vitals.temp && <span>Temp: {draft.vitals.temp}</span>}
                    {draft.vitals.pulse && <span>Pulse: {draft.vitals.pulse}</span>}
                    {draft.vitals.weight && <span>Wt: {draft.vitals.weight}</span>}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <p className="text-2xl font-serif font-bold text-[#0F766E] leading-none">℞</p>
                {draft.medications.filter((m) => m.name.trim()).length === 0 ? (
                  <p className="text-sm text-[#64748B] italic py-4">
                    Add medications in the composer or dictate a patient note above.
                  </p>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#CBD5E1] text-[11px] font-semibold text-[#475569]">
                        <th className="py-2 pr-3">Medicine</th>
                        <th className="py-2 px-2">Dosage</th>
                        <th className="py-2 px-2">Schedule</th>
                        <th className="py-2 pl-2">Duration</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEFF3] text-sm">
                      {draft.medications
                        .filter((m) => m.name.trim())
                        .map((med, i) => {
                          const mDir = detectTextDirection(med.instructionsUr, draft.language);
                          const mFont = getScriptFontClass(med.instructionsUr, draft.language);
                          return (
                            <tr key={i}>
                              <td className="py-3 pr-3 align-top">
                                <p className="font-semibold text-[#111827]">{med.name}</p>
                                {med.instructionsEn && (
                                  <p className="text-xs text-[#475569] mt-0.5">{med.instructionsEn}</p>
                                )}
                                {showLocalNotes && med.instructionsUr && (
                                  <p
                                    dir={mDir}
                                    className={`text-sm text-[#0F766E] mt-1 ${mFont} ${
                                      mDir === 'rtl' ? 'text-right' : ''
                                    }`}
                                  >
                                    {med.instructionsUr}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-2 align-top font-mono text-xs tabular-nums text-[#334155]">
                                {med.dosage || '—'}
                              </td>
                              <td className="py-3 px-2 align-top font-mono text-xs tabular-nums text-[#334155]">
                                {med.frequency || '—'}
                              </td>
                              <td className="py-3 pl-2 align-top text-xs text-[#334155]">
                                {med.duration || '—'}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                )}
              </div>

              {(draft.adviceEn || (showLocalNotes && draft.adviceUr)) && (
                <div className="pt-4 border-t border-[#E2E6EC] space-y-2">
                  <h4 className="text-xs font-semibold text-[#475569]">Advice &amp; Care Instructions</h4>
                  {draft.adviceEn && <p className="text-xs leading-relaxed text-[#334155]">{draft.adviceEn}</p>}
                  {showLocalNotes && draft.adviceUr && (
                    <p
                      dir={localDir}
                      className={`text-sm text-[#111827] pt-1 ${localFont} ${
                        localDir === 'rtl' ? 'text-right' : ''
                      }`}
                    >
                      {draft.adviceUr}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="pt-12 mt-8 flex items-end justify-between text-xs text-[#64748B]">
              <p>Generated with VoxaOS Doctor Mode</p>
              <div className="text-center min-w-[180px]">
                <div className="border-b border-[#334155] h-8 mb-1.5" />
                <p className="font-semibold text-[#111827]">
                  {settings.doctorName || 'Physician Signature'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Saved Prescriptions ({prescriptions.length})</h2>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search patient or Rx #"
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] w-56"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] overflow-x-auto">
          {filteredList.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              No saved prescriptions yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[#E2E6EC] dark:border-[#242C37] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-4">Rx Number</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Diagnosis</th>
                  <th className="py-3 px-4">Medicines</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF3] dark:divide-[#202731] text-sm">
                {filteredList.map((rx) => (
                  <tr
                    key={rx.id}
                    className={`hover:bg-[#F9FAFB] dark:hover:bg-[#1B222C] ${
                      draft.id === rx.id ? 'bg-[#F0FDFA]/60 dark:bg-[#0D2624]/40' : ''
                    }`}
                  >
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#0F766E] dark:text-[#5EEAD4]">
                      {rx.rxNumber}
                    </td>
                    <td className="py-3 px-4 font-medium">
                      {rx.patientName}
                      <span className="text-xs text-[#64748B] ml-2">
                        {rx.patientAge} {rx.patientGender}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#526071] dark:text-[#9CA8B8]">
                      {rx.diagnosis || rx.complaint || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">{rx.medications.length}</td>
                    <td className="py-3 px-4 text-xs text-[#64748B] tabular-nums">
                      {new Date(rx.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => loadPrescription(rx)}
                        className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(rx.id)}
                        className="text-xs text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
