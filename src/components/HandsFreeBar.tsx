import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, Mic, MicOff, Settings, Unlock } from 'lucide-react';
import {
  extractWakeCommand,
  getLastSpeechMeta,
  getSpeechRecognitionCtor,
  isContinuousSpeechSupported,
  isSystemSpeaking,
  speakInstantFeedback,
  stopInstantFeedback,
  subscribeSpeakingState,
  type SpeechRecognitionLike,
} from '../lib/browserSpeech.ts';
import { getLanguageMeta } from '../lib/languages.ts';
import { emitToast } from '../lib/toast.ts';
import type { LanguageOption } from '../types.ts';

interface HandsFreeBarProps {
  enabled: boolean;
  language: LanguageOption;
  wakePhrase: string;
  requireWakePhrase: boolean;
  hasPasscode: boolean;
  isUnlocked: boolean;
  awaitingPin: boolean;
  isBusy: boolean;
  onToggleEnabled: () => void | Promise<void>;
  onCommand: (transcript: string) => Promise<{ reply: string; lang?: string }>;
  onSubmitPin: (spokenPin: string) => Promise<{ ok: boolean; reply: string }>;
  onToggleLock: () => void;
  onOpenSettings: () => void;
}

type EngineState = 'idle' | 'listening' | 'processing' | 'speaking' | 'awaiting_pin' | 'error';

export function HandsFreeBar({
  enabled,
  language,
  wakePhrase,
  requireWakePhrase,
  hasPasscode,
  isUnlocked,
  awaitingPin,
  isBusy,
  onToggleEnabled,
  onCommand,
  onSubmitPin,
  onToggleLock,
  onOpenSettings,
}: HandsFreeBarProps) {
  const supported = isContinuousSpeechSupported();
  const [engineState, setEngineState] = useState<EngineState>('idle');
  const [interimText, setInterimText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const enabledRef = useRef(enabled);
  const languageRef = useRef(language);
  const wakePhraseRef = useRef(wakePhrase);
  const requireWakeRef = useRef(requireWakePhrase);
  const awaitingPinRef = useRef(awaitingPin);
  const onCommandRef = useRef(onCommand);
  const onSubmitPinRef = useRef(onSubmitPin);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const speakingRef = useRef(false);
  const processingRef = useRef(false);
  const fatalErrorRef = useRef(false);
  const directWindowUntilRef = useRef(0);

  enabledRef.current = enabled;
  languageRef.current = language;
  wakePhraseRef.current = wakePhrase;
  requireWakeRef.current = requireWakePhrase;
  awaitingPinRef.current = awaitingPin;
  onCommandRef.current = onCommand;
  onSubmitPinRef.current = onSubmitPin;

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopRecognition = useCallback(() => {
    clearRestartTimer();
    const rec = recognitionRef.current;
    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore abort errors
      }
      recognitionRef.current = null;
    }
  }, [clearRestartTimer]);

  const startRecognitionRef = useRef<() => void>(() => {});

  const scheduleRestart = useCallback(
    (delayMs = 350) => {
      clearRestartTimer();
      if (!enabledRef.current || fatalErrorRef.current || speakingRef.current || processingRef.current) {
        return;
      }
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (enabledRef.current && !fatalErrorRef.current && !speakingRef.current && !processingRef.current) {
          startRecognitionRef.current();
        }
      }, delayMs);
    },
    [clearRestartTimer],
  );

  const speakAndResume = useCallback(
    (reply: string, langCode?: string) => {
      if (!reply.trim()) {
        speakingRef.current = false;
        if (enabledRef.current) {
          setEngineState(awaitingPinRef.current ? 'awaiting_pin' : 'listening');
          scheduleRestart(500);
        } else {
          setEngineState('idle');
        }
        return;
      }
      speakingRef.current = true;
      stopRecognition();
      setInterimText('');
      setEngineState('speaking');
      speakInstantFeedback(reply, langCode || languageRef.current, () => {
        speakingRef.current = false;
        if (enabledRef.current && !fatalErrorRef.current) {
          setEngineState(awaitingPinRef.current ? 'awaiting_pin' : 'listening');
          scheduleRestart(500);
        } else {
          setEngineState('idle');
        }
      });
    },
    [scheduleRestart, stopRecognition],
  );

  const isLikelySelfEcho = useCallback((candidate: string): boolean => {
    const meta = getLastSpeechMeta();
    if (!meta.endedAt) return false;
    const elapsed = Date.now() - meta.endedAt;
    if (elapsed < 450) return true;
    if (elapsed > 2800 || !meta.text) return false;

    const normalize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const heard = normalize(candidate);
    const spoken = normalize(meta.text);
    if (!heard || !spoken) return false;
    if (heard.length >= 4 && spoken.includes(heard)) return true;

    const heardWords = heard.split(' ').filter((w) => w.length > 2);
    if (heardWords.length >= 2) {
      const spokenSet = new Set(spoken.split(' '));
      const overlap = heardWords.filter((w) => spokenSet.has(w)).length;
      if (overlap / heardWords.length >= 0.7) return true;
    }
    return false;
  }, []);

  const handleFinalTranscript = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || processingRef.current || speakingRef.current || isSystemSpeaking()) return;
      if (isLikelySelfEcho(text)) return;

      // Passcode verification mode: never log or echo spoken PIN
      if (awaitingPinRef.current) {
        processingRef.current = true;
        stopRecognition();
        setInterimText('');
        setEngineState('processing');
        setNotice('Checking voice passcode...');
        try {
          const result = await onSubmitPinRef.current(text);
          setNotice(result.reply);
          processingRef.current = false;
          speakAndResume(result.reply, languageRef.current);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Could not verify passcode.';
          setNotice(msg);
          processingRef.current = false;
          speakAndResume(msg, 'en');
        }
        return;
      }

      const now = Date.now();
      let commandText = text;
      const inDirectWindow = now < directWindowUntilRef.current;

      if (requireWakeRef.current && !inDirectWindow) {
        const wake = extractWakeCommand(text, wakePhraseRef.current);
        if (!wake.matched) {
          return;
        }
        if (!wake.command) {
          directWindowUntilRef.current = Date.now() + 10000;
          setNotice('Listening for your command...');
          speakAndResume("Yes, I'm listening.", languageRef.current);
          return;
        }
        commandText = wake.command;
      }

      directWindowUntilRef.current = 0;
      processingRef.current = true;
      stopRecognition();
      setInterimText('');
      setEngineState('processing');
      setNotice(`Heard: "${commandText}"`);

      try {
        const result = await onCommandRef.current(commandText);
        setNotice(result.reply || 'Done.');
        processingRef.current = false;
        speakAndResume(result.reply, result.lang || languageRef.current);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not process voice command.';
        setNotice(msg);
        emitToast(msg, 'error');
        processingRef.current = false;
        speakAndResume(msg, 'en');
      }
    },
    [isLikelySelfEcho, speakAndResume, stopRecognition],
  );

  const startRecognition = useCallback(() => {
    if (!supported || !enabledRef.current || speakingRef.current || processingRef.current) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    stopRecognition();

    const rec = new Ctor();
    const meta = getLanguageMeta(languageRef.current === 'auto' ? 'en' : languageRef.current);
    rec.lang = meta.bcp47 || 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      if (!enabledRef.current) return;
      setEngineState(awaitingPinRef.current ? 'awaiting_pin' : 'listening');
    };

    rec.onresult = (event) => {
      if (!enabledRef.current || speakingRef.current || processingRef.current || isSystemSpeaking()) return;
      const sinceSpeechEnded = Date.now() - getLastSpeechMeta().endedAt;
      if (getLastSpeechMeta().endedAt && sinceSpeechEnded < 450) return;
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const alt = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += ` ${alt}`;
        } else {
          interim += ` ${alt}`;
        }
      }
      if (awaitingPinRef.current) {
        // Mask interim text when waiting for a secret passcode
        setInterimText(interim.trim() ? 'Listening for passcode...' : '');
      } else {
        setInterimText(interim.trim());
      }
      if (finalChunk.trim()) {
        void handleFinalTranscript(finalChunk);
      }
    };

    rec.onerror = (event) => {
      const code = event?.error || '';
      const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      // When switching to ChatGPT/YouTube/another app, Android temporarily pauses the mic.
      // Do not mark it fatal or show an error banner—visibilitychange will auto-resume on return.
      if (isHidden && (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture' || code === 'aborted')) {
        stopRecognition();
        return;
      }
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        fatalErrorRef.current = true;
        setEngineState('error');
        const msg = 'Microphone access was blocked. Allow microphone permission in your browser and toggle Hands-Free again.';
        setNotice(msg);
        emitToast(msg, 'error');
        stopRecognition();
        return;
      }
      if (code === 'audio-capture') {
        fatalErrorRef.current = true;
        setEngineState('error');
        const msg = 'No microphone detected. Connect a microphone or use the text composer below.';
        setNotice(msg);
        emitToast(msg, 'error');
        stopRecognition();
        return;
      }
      if (code === 'no-speech' || code === 'aborted') {
        scheduleRestart(380);
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      if (enabledRef.current && !fatalErrorRef.current && !speakingRef.current && !processingRef.current) {
        scheduleRestart(380);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      scheduleRestart(500);
    }
  }, [handleFinalTranscript, scheduleRestart, stopRecognition, supported]);

  startRecognitionRef.current = startRecognition;

  useEffect(() => {
    if (!supported) {
      setEngineState('idle');
      return;
    }
    if (enabled) {
      fatalErrorRef.current = false;
      setNotice(null);
      startRecognition();
    } else {
      fatalErrorRef.current = false;
      directWindowUntilRef.current = 0;
      setInterimText('');
      stopInstantFeedback();
      stopRecognition();
      setEngineState('idle');
    }
    return () => {
      stopRecognition();
      stopInstantFeedback();
    };
  }, [enabled, language, startRecognition, stopRecognition, supported]);

  useEffect(() => {
    const unsubscribe = subscribeSpeakingState((speaking) => {
      if (speaking) {
        speakingRef.current = true;
        stopRecognition();
        setInterimText('');
        if (enabledRef.current) {
          setEngineState('speaking');
        }
      } else {
        speakingRef.current = false;
        if (enabledRef.current && !fatalErrorRef.current && !processingRef.current) {
          setEngineState(awaitingPinRef.current ? 'awaiting_pin' : 'listening');
          scheduleRestart(500);
        } else if (!enabledRef.current) {
          setEngineState('idle');
        }
      }
    });
    return unsubscribe;
  }, [scheduleRestart, stopRecognition]);

  useEffect(() => {
    if (!supported) return;
    const handleReturnToTab = () => {
      if (document.visibilityState !== 'visible') return;
      if (!enabledRef.current) return;
      fatalErrorRef.current = false;
      setNotice((prev) =>
        prev && /microphone access was blocked|no microphone detected|microphone paused/i.test(prev)
          ? null
          : prev,
      );
      speakingRef.current = isSystemSpeaking();
      if (!processingRef.current && !isSystemSpeaking()) {
        setEngineState(awaitingPinRef.current ? 'awaiting_pin' : 'listening');
        scheduleRestart(350);
      }
    };
    document.addEventListener('visibilitychange', handleReturnToTab);
    window.addEventListener('focus', handleReturnToTab);
    return () => {
      document.removeEventListener('visibilitychange', handleReturnToTab);
      window.removeEventListener('focus', handleReturnToTab);
    };
  }, [scheduleRestart, supported]);

  useEffect(() => {
    if (enabled && !speakingRef.current && !processingRef.current && !fatalErrorRef.current) {
      setEngineState(awaitingPin ? 'awaiting_pin' : 'listening');
    }
  }, [awaitingPin, enabled]);

  const statusLabel = !supported
    ? 'Continuous listening unavailable in this browser (use Chrome or Edge, or press Record below).'
    : engineState === 'awaiting_pin'
      ? 'Waiting for your secret voice passcode...'
      : engineState === 'processing' || isBusy
        ? 'Processing command...'
        : engineState === 'speaking'
          ? 'Speaking confirmation...'
          : engineState === 'error'
            ? 'Microphone paused'
            : enabled
              ? requireWakePhrase
                ? `Listening for "${wakePhrase || 'Hey VoxaOS'}"`
                : 'Listening continuously (no wake word required)'
              : 'Hands-free listening is off';

  return (
    <div
      className={`rounded-xl border p-4 transition-colors ${
        enabled
          ? 'border-[#0F766E] dark:border-[#115E59] bg-[#F0FDFA] dark:bg-[#0D2624]'
          : 'border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22]'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`mt-0.5 p-2 rounded-lg shrink-0 ${
              enabled
                ? 'bg-[#0F766E] text-white'
                : 'bg-[#F1F3F6] dark:bg-[#1E2530] text-[#526071] dark:text-[#8B97A6]'
            }`}
          >
            {enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Hands-Free Voice Engine
            </p>
            <p className="text-xs text-[#526071] dark:text-[#9CA8B8]">{statusLabel}</p>
            {interimText && (
              <p className="text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] truncate pt-0.5">
                {interimText}
              </p>
            )}
            {notice && !interimText && (
              <p className="text-xs text-[#526071] dark:text-[#9CA8B8] truncate pt-0.5">
                {notice}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasPasscode && (
            <button
              type="button"
              onClick={onToggleLock}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                isUnlocked
                  ? 'border-[#0F766E] bg-white dark:bg-[#161B22] text-[#0F766E] dark:text-[#5EEAD4]'
                  : 'border-[#E2E6EC] dark:border-[#2C3542] bg-white dark:bg-[#161B22] text-[#526071] dark:text-[#8B97A6]'
              }`}
              title={isUnlocked ? 'Lock voice PIN session' : 'Voice PIN session locked'}
            >
              {isUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{isUnlocked ? 'Unlocked' : 'Locked'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Configure wake word, voice PIN, and MacroDroid"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-white dark:bg-[#161B22] text-[#526071] dark:text-[#8B97A6] hover:text-[#111827] dark:hover:text-[#F0F3F6] cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Wake &amp; PIN</span>
          </button>
          <button
            type="button"
            disabled={!supported && !enabled}
            onClick={() => void onToggleEnabled()}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50 ${
              enabled
                ? 'bg-[#B91C1C] hover:bg-[#991B1B] text-white'
                : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
            }`}
          >
            {enabled ? 'Stop Hands-Free' : 'Start Hands-Free'}
          </button>
        </div>
      </div>
    </div>
  );
}
