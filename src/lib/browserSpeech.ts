import { getLanguageMeta } from './languages.ts';

export const AUTO_MALE_VOICE_VALUE = 'auto-male';
export const TTS_DEFAULT_RATE = 0.98;
export const TTS_DEFAULT_PITCH = 0.95;

type SpeakingListener = (speaking: boolean) => void;

let isSpeakingState = false;
let lastSpokenText = '';
let lastSpeechEndedAt = 0;
let activeFinishTimer: number | null = null;
let preferredTtsVoicePref: string = AUTO_MALE_VOICE_VALUE;
let lockedAutoMaleVoiceId: string | null = null;
let voiceListenerAttached = false;
const speakingListeners = new Set<SpeakingListener>();

const MALE_EXACT_PRIORITY = [
  'google uk english male',
  'salman',
  'rishi',
  'david',
  'daniel',
];

const MALE_HINT_TOKENS = [
  'male',
  'david',
  'daniel',
  'rishi',
  'salman',
  'asad',
  'uzair',
  'hassan',
  'ahmed',
  'hamza',
  'tariq',
  'madhur',
  'prabhat',
  'arjun',
  'mark',
  'george',
  'james',
  'alex',
  'thomas',
  'oliver',
  'guy',
  'aaron',
  'fred',
  'ryan',
  'andrew',
  'brian',
  'christopher',
  'eric',
  'william',
  'richard',
  'john',
  'maged',
  'tarik',
];

const FEMALE_HINT_TOKENS = [
  'female',
  'zira',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'fiona',
  'susan',
  'hazel',
  'heera',
  'swara',
  'neerja',
  'uzma',
  'sana',
  'ayesha',
  'fatima',
  'aria',
  'jenny',
  'sonia',
  'libby',
  'ava',
  'emma',
  'olivia',
  'natasha',
  'catherine',
  'linda',
  'emily',
  'google uk english female',
  'google us english',
];

function ensureVoicesChangedListener(): void {
  if (voiceListenerAttached || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  voiceListenerAttached = true;
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      // Re-resolve once full voice list arrives only if we didn't find a strong male voice yet
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      if (!lockedAutoMaleVoiceId) {
        const picked = resolveBestMaleVoice(voices);
        if (picked) lockedAutoMaleVoiceId = picked.voiceURI || picked.name;
      } else {
        const stillExists = voices.some(
          (v) => (v.voiceURI || v.name) === lockedAutoMaleVoiceId,
        );
        if (!stillExists) {
          const picked = resolveBestMaleVoice(voices);
          lockedAutoMaleVoiceId = picked ? picked.voiceURI || picked.name : null;
        }
      }
    });
  } catch {
    // ignore listener errors
  }
}

export function getAvailableSpeechVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  ensureVoicesChangedListener();
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

export function isLikelyMaleVoice(voice: SpeechSynthesisVoice): boolean {
  const hay = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  if (hay.includes('female')) return false;
  if (MALE_HINT_TOKENS.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(hay))) {
    return true;
  }
  return false;
}

function scoreMaleVoice(voice: SpeechSynthesisVoice): number {
  const name = voice.name.toLowerCase();
  const uri = voice.voiceURI.toLowerCase();
  const hay = `${name} ${uri}`;
  const lang = (voice.lang || '').toLowerCase();

  let score = 0;

  // Hard avoid clearly labeled female voices
  if (hay.includes('female')) score -= 1000;
  else if (FEMALE_HINT_TOKENS.some((tok) => hay.includes(tok))) score -= 250;

  // Top explicit priorities requested
  const exactIdx = MALE_EXACT_PRIORITY.findIndex((tok) => hay.includes(tok));
  if (exactIdx !== -1) {
    score += 500 - exactIdx * 20;
  } else if (hay.includes('male')) {
    score += 380;
  } else if (MALE_HINT_TOKENS.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(hay))) {
    score += 280;
  }

  // Prefer natural Urdu / Hindi / English system voices
  if (lang.startsWith('ur') || lang.startsWith('hi')) {
    score += score > 0 ? 120 : 15;
  } else if (lang.startsWith('en-gb') || lang.startsWith('en-us') || lang.startsWith('en-in')) {
    score += 70;
  } else if (lang.startsWith('en')) {
    score += 50;
  } else {
    score -= 120;
  }

  if (hay.includes('natural') || hay.includes('neural') || hay.includes('enhanced')) {
    score += 25;
  }
  if (voice.localService) score += 10;

  return score;
}

export function resolveBestMaleVoice(
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const ranked = [...voices].sort((a, b) => {
    const diff = scoreMaleVoice(b) - scoreMaleVoice(a);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
  return ranked[0] || null;
}

export function setPreferredTtsVoice(voiceId: string): void {
  const clean = (voiceId || AUTO_MALE_VOICE_VALUE).trim() || AUTO_MALE_VOICE_VALUE;
  if (clean !== preferredTtsVoicePref) {
    preferredTtsVoicePref = clean;
    if (clean === AUTO_MALE_VOICE_VALUE) {
      lockedAutoMaleVoiceId = null;
    }
  }
}

export function getPreferredTtsVoice(): string {
  return preferredTtsVoicePref;
}

export function resolveLockedTtsVoice(
  overrideVoiceId?: string,
): SpeechSynthesisVoice | null {
  const voices = getAvailableSpeechVoices();
  if (!voices.length) return null;

  const pref = (overrideVoiceId || preferredTtsVoicePref || AUTO_MALE_VOICE_VALUE).trim();
  if (pref && pref !== AUTO_MALE_VOICE_VALUE) {
    const exact = voices.find((v) => v.voiceURI === pref || v.name === pref);
    if (exact) return exact;
  }

  // Keep auto-selected male voice locked so it never switches randomly between utterances
  if (lockedAutoMaleVoiceId) {
    const cached = voices.find(
      (v) => (v.voiceURI || v.name) === lockedAutoMaleVoiceId,
    );
    if (cached) return cached;
  }

  const picked = resolveBestMaleVoice(voices);
  if (picked) {
    lockedAutoMaleVoiceId = picked.voiceURI || picked.name;
  }
  return picked;
}

function notifySpeaking(speaking: boolean): void {
  if (isSpeakingState === speaking) return;
  isSpeakingState = speaking;
  if (!speaking) {
    lastSpeechEndedAt = Date.now();
  }
  speakingListeners.forEach((listener) => {
    try {
      listener(speaking);
    } catch {
      // ignore listener errors
    }
  });
}

export function isSystemSpeaking(): boolean {
  return isSpeakingState;
}

export function getLastSpeechMeta(): { text: string; endedAt: number } {
  return { text: lastSpokenText, endedAt: lastSpeechEndedAt };
}

export function subscribeSpeakingState(listener: SpeakingListener): () => void {
  speakingListeners.add(listener);
  return () => {
    speakingListeners.delete(listener);
  };
}

/**
 * Browser-native Web Speech API synthesis for instant, zero-latency spoken confirmations.
 * Locks onto a consistent natural Male voice (rate 0.98, pitch 0.95) and notifies global
 * listeners while speaking so continuous listening never hears VoxaOS's own voice.
 */
export function speakInstantFeedback(
  text: string,
  languageCode = 'en',
  onDone?: () => void,
  overrideVoiceId?: string,
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone?.();
    return false;
  }

  const trimmed = text.trim();
  if (!trimmed) {
    onDone?.();
    return false;
  }

  try {
    if (activeFinishTimer !== null) {
      window.clearTimeout(activeFinishTimer);
      activeFinishTimer = null;
    }
    window.speechSynthesis.cancel();
    const spokenSlice = trimmed.slice(0, 320);
    lastSpokenText = spokenSlice;
    const utterance = new SpeechSynthesisUtterance(spokenSlice);
    const meta = getLanguageMeta(languageCode === 'auto' ? 'en' : languageCode);
    const fallbackBcp47 = meta.bcp47 || 'en-US';

    const selectedVoice = resolveLockedTtsVoice(overrideVoiceId);
    if (selectedVoice) {
      utterance.voice = selectedVoice;
      // Align utterance.lang with the locked voice's locale so Chrome/Android
      // does not silently override our male voice with a different gender voice.
      utterance.lang = selectedVoice.lang || fallbackBcp47;
    } else {
      utterance.lang = fallbackBcp47;
    }

    utterance.rate = TTS_DEFAULT_RATE;
    utterance.pitch = TTS_DEFAULT_PITCH;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (activeFinishTimer !== null) {
        window.clearTimeout(activeFinishTimer);
        activeFinishTimer = null;
      }
      notifySpeaking(false);
      onDone?.();
    };

    utterance.onend = finish;
    utterance.onerror = finish;
    // Safety timer in case some mobile browsers fail to fire onend
    activeFinishTimer = window.setTimeout(
      finish,
      Math.min(12000, Math.max(3000, spokenSlice.length * 85)),
    );

    notifySpeaking(true);
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    notifySpeaking(false);
    onDone?.();
    return false;
  }
}

export function previewTtsVoice(
  voiceId: string,
  sampleText = 'Hello, I am VoxaOS. Ready for your command.',
): boolean {
  return speakInstantFeedback(sampleText, 'en', undefined, voiceId);
}

export function stopInstantFeedback(): void {
  try {
    if (activeFinishTimer !== null) {
      window.clearTimeout(activeFinishTimer);
      activeFinishTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  } finally {
    notifySpeaking(false);
  }
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      length: number;
      [index: number]: { transcript: string; confidence: number };
    };
  };
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isContinuousSpeechSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

/**
 * Checks whether a spoken transcript starts with or contains the wake phrase.
 * Returns { matched, command } where `command` is the remaining spoken text after the wake phrase.
 */
export function extractWakeCommand(
  transcript: string,
  wakePhrase: string,
): { matched: boolean; command: string } {
  const cleanText = transcript.trim();
  const cleanWake = (wakePhrase || 'Hey VoxaOS').trim().toLowerCase();
  if (!cleanText) return { matched: false, command: '' };
  if (!cleanWake) return { matched: true, command: cleanText };

  const lower = cleanText.toLowerCase();
  // Tolerate minor speech-to-text spacing variations like "hey voxa os" / "hey voxaos"
  const compactWake = cleanWake.replace(/\s+/g, '');
  const tokens = cleanText.split(/\s+/);
  const wakeTokenCount = cleanWake.split(/\s+/).length;

  for (let i = 0; i <= tokens.length - 1; i++) {
    const slice = tokens.slice(i, i + wakeTokenCount + 1).join('').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff\u0900-\u097f]/g, '');
    const target = compactWake.replace(/[^a-z0-9\u0600-\u06ff\u0900-\u097f]/g, '');
    if (target && slice.startsWith(target)) {
      const idx = lower.indexOf(cleanWake);
      if (idx !== -1) {
        const after = cleanText.slice(idx + cleanWake.length).replace(/^[,.:;\s]+/, '').trim();
        return { matched: true, command: after };
      }
      const afterTokens = tokens.slice(i + wakeTokenCount).join(' ').replace(/^[,.:;\s]+/, '').trim();
      return { matched: true, command: afterTokens };
    }
  }

  // Fallback direct substring check
  const directIdx = lower.indexOf(cleanWake);
  if (directIdx !== -1) {
    const after = cleanText.slice(directIdx + cleanWake.length).replace(/^[,.:;\s]+/, '').trim();
    return { matched: true, command: after };
  }

  return { matched: false, command: '' };
}
