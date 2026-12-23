import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Globe, Loader2, Mic, Send, Square } from 'lucide-react';
import { pickSupportedMimeType, transcribeBlob } from '../lib/audio.ts';
import {
  getSpeechRecognitionCtor,
  type SpeechRecognitionLike,
} from '../lib/browserSpeech.ts';
import {
  GLOBAL_LANGUAGES,
  detectTextDirection,
  getLanguageMeta,
  getScriptFontClass,
} from '../lib/languages.ts';
import { emitToast } from '../lib/toast.ts';
import type { LanguageOption } from '../types.ts';

interface VoiceComposerProps {
  placeholder: string;
  submitLabel?: string;
  language: LanguageOption;
  onLanguageChange: (lang: LanguageOption) => void;
  onSubmit: (transcript: string) => Promise<void>;
  isBusy?: boolean;
  examples?: Array<{ label: string; text: string; lang: string }>;
  compact?: boolean;
}

const SILENCE_AUTO_SUBMIT_MS = 1500;

type VoiceStage = 'idle' | 'listening' | 'transcribing' | 'processing' | 'done';

export function VoiceComposer({
  placeholder,
  submitLabel = 'Run Command',
  language,
  onLanguageChange,
  onSubmit,
  isBusy = false,
  examples = [],
  compact = false,
}: VoiceComposerProps) {
  const [text, setText] = useState('');
  const [stage, setStage] = useState<VoiceStage>('idle');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const onSubmitRef = useRef(onSubmit);
  const languageRef = useRef(language);
  onSubmitRef.current = onSubmit;
  languageRef.current = language;

  // MediaRecorder + VAD refs
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const vadRafRef = useRef<number | null>(null);

  // Live SpeechRecognition refs
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const liveTranscriptRef = useRef('');
  const autoSubmittedRef = useRef(false);
  const doneTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (vadRafRef.current !== null) {
      window.cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const stopStreamTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const abortRecognition = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      stopStreamTracks();
      abortRecognition();
      if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
    };
  }, [abortRecognition, clearTimers, stopStreamTracks]);

  const reportError = useCallback((message: string) => {
    setError(message);
    setStage('idle');
    emitToast(message, 'error');
  }, []);

  const markDone = useCallback(() => {
    setStage('done');
    if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
    doneTimerRef.current = window.setTimeout(() => {
      setStage((prev) => (prev === 'done' ? 'idle' : prev));
    }, 3000);
  }, []);

  const runGeneration = useCallback(
    async (rawTranscript: string) => {
      const cleaned = rawTranscript.trim();
      if (!cleaned) {
        setStage('idle');
        return;
      }
      setError(null);
      setText(cleaned);
      setStage('processing');
      try {
        await onSubmitRef.current(cleaned);
        setText('');
        markDone();
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Could not process command with Gemini.';
        reportError(msg);
      }
    },
    [markDone, reportError],
  );

  const finishLiveRecognition = useCallback(
    (explicitText?: string) => {
      if (autoSubmittedRef.current) return;
      autoSubmittedRef.current = true;
      const finalSpeech = (explicitText ?? liveTranscriptRef.current).trim();
      clearTimers();
      abortRecognition();
      setRecordingSeconds(0);
      if (!finalSpeech) {
        reportError('No speech detected. Please speak clearly and try again.');
        return;
      }
      void runGeneration(finalSpeech);
    },
    [abortRecognition, clearTimers, reportError, runGeneration],
  );

  const startMediaRecorderFallback = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      reportError('Microphone recording is not supported in this browser. Type your command instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        clearTimers();
        stopStreamTracks();
        setRecordingSeconds(0);
        const blob = new Blob(chunksRef.current, { type: mimeType || 'audio/webm' });
        if (blob.size < 250) {
          reportError('Recording was too short. Please speak a full phrase.');
          return;
        }
        setStage('transcribing');
        try {
          const transcript = await transcribeBlob(blob, languageRef.current);
          if (!transcript?.trim()) {
            reportError('Could not detect speech in the recording. Please try again.');
            return;
          }
          await runGeneration(transcript);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Audio transcription failed.';
          reportError(msg);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setStage('listening');
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      // Voice Activity Detection: auto-stop after 1.5s of silence once speech begins
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const audioCtx = new AudioCtx();
          audioCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          let hasSpoken = false;
          let silenceStart = 0;

          const tick = () => {
            if (!recorderRef.current || recorderRef.current.state !== 'recording') return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            if (rms > 0.03) {
              hasSpoken = true;
              silenceStart = 0;
            } else if (hasSpoken) {
              if (!silenceStart) silenceStart = Date.now();
              else if (Date.now() - silenceStart >= SILENCE_AUTO_SUBMIT_MS) {
                recorderRef.current.stop();
                return;
              }
            }
            vadRafRef.current = window.requestAnimationFrame(tick);
          };
          vadRafRef.current = window.requestAnimationFrame(tick);
        }
      } catch {
        // If Web Audio VAD fails, user can still stop manually
      }
    } catch {
      reportError('Microphone access was denied. Please allow microphone permission or type below.');
    }
  }, [clearTimers, reportError, runGeneration, stopStreamTracks]);

  const handleStartDictation = async () => {
    setError(null);
    if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
    autoSubmittedRef.current = false;
    liveTranscriptRef.current = '';

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      await startMediaRecorderFallback();
      return;
    }

    abortRecognition();
    const rec = new Ctor();
    const meta = getLanguageMeta(languageRef.current === 'auto' ? 'en' : languageRef.current);
    rec.lang = meta.bcp47 || 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalAcc = '';

    rec.onstart = () => {
      setStage('listening');
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    };

    rec.onresult = (event) => {
      if (autoSubmittedRef.current) return;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const chunk = res[0]?.transcript || '';
        if (res.isFinal) {
          finalAcc += ` ${chunk}`;
        } else {
          interim += ` ${chunk}`;
        }
      }
      const combined = `${finalAcc} ${interim}`.replace(/\s+/g, ' ').trim();
      liveTranscriptRef.current = combined;
      setText(combined);

      // Reset 1.5s silence auto-submit timer every time user speaks new words
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
      }
      if (combined) {
        silenceTimerRef.current = window.setTimeout(() => {
          finishLiveRecognition(combined);
        }, SILENCE_AUTO_SUBMIT_MS);
      }
    };

    rec.onerror = (event) => {
      const code = event?.error || '';
      if (autoSubmittedRef.current) return;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        clearTimers();
        abortRecognition();
        reportError('Microphone access was blocked. Allow microphone permission in your browser.');
        return;
      }
      if (code === 'network' || code === 'language-not-supported') {
        clearTimers();
        abortRecognition();
        void startMediaRecorderFallback();
        return;
      }
      if (code === 'audio-capture') {
        clearTimers();
        abortRecognition();
        reportError('No microphone detected. Connect a microphone or type below.');
        return;
      }
      if (code === 'no-speech') {
        if (liveTranscriptRef.current.trim()) {
          finishLiveRecognition();
        }
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      if (!autoSubmittedRef.current) {
        if (liveTranscriptRef.current.trim()) {
          finishLiveRecognition();
        } else {
          clearTimers();
          setRecordingSeconds(0);
          setStage('idle');
        }
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      clearTimers();
      abortRecognition();
      await startMediaRecorderFallback();
    }
  };

  const handleStopDictation = () => {
    if (recognitionRef.current) {
      finishLiveRecognition();
      return;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleSubmitForm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned || isBusy || stage === 'processing' || stage === 'transcribing') return;
    await runGeneration(cleaned);
  };

  const isListening = stage === 'listening';
  const isWorking = isBusy || stage === 'processing' || stage === 'transcribing';
  const inputDir = detectTextDirection(text, language);
  const inputFont = getScriptFontClass(text, language);
  const formattedTime = `${Math.floor(recordingSeconds / 60)}:${String(recordingSeconds % 60).padStart(2, '0')}`;

  const statusText =
    stage === 'listening'
      ? `Listening... ${formattedTime} (auto-runs after 1.5s pause)`
      : stage === 'transcribing'
        ? 'Transcribing audio...'
        : stage === 'processing' || isBusy
          ? 'Processing with Gemini...'
          : stage === 'done'
            ? 'Done!'
            : 'Speak freely — auto-generates after a 1.5s pause';

  return (
    <div
      className={`rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] ${compact ? 'p-4' : 'p-6'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <div className="relative flex items-center">
            <Globe className="w-3.5 h-3.5 text-[#0F766E] dark:text-[#5EEAD4] absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Voice input language"
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] text-[#111827] dark:text-[#F0F3F6] cursor-pointer"
            >
              {GLOBAL_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.code === 'auto' ? 'Auto Detect (All Languages)' : `${lang.label} — ${lang.nativeLabel}`}
                </option>
              ))}
            </select>
          </div>
          {language !== 'auto' && (
            <button
              type="button"
              onClick={() => onLanguageChange('auto')}
              className="text-xs text-[#64748B] hover:text-[#0F766E] dark:hover:text-[#5EEAD4] cursor-pointer whitespace-nowrap"
            >
              Reset to Auto
            </button>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1.5 text-xs font-medium tabular-nums ${
            stage === 'done'
              ? 'text-[#0F766E] dark:text-[#5EEAD4]'
              : stage === 'listening' || stage === 'processing' || stage === 'transcribing' || isBusy
                ? 'text-[#0F766E] dark:text-[#5EEAD4]'
                : 'text-[#64748B] dark:text-[#8B97A6]'
          }`}
          role="status"
          aria-live="polite"
        >
          {(stage === 'processing' || stage === 'transcribing' || isBusy) && (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          )}
          {stage === 'done' && <CheckCircle2 className="w-3.5 h-3.5" />}
          <span>{statusText}</span>
        </span>
      </div>

      <form onSubmit={handleSubmitForm} className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
        <button
          type="button"
          onClick={isListening ? handleStopDictation : () => void handleStartDictation()}
          disabled={isWorking}
          aria-label={isListening ? 'Stop recording and generate' : 'Start voice dictation'}
          className={`flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[48px] ${
            isListening
              ? 'bg-[#B91C1C] hover:bg-[#991B1B] text-white'
              : 'bg-[#0F766E] hover:bg-[#115E59] text-white disabled:opacity-60'
          }`}
        >
          {isWorking ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isListening ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Mic className="w-4 h-4" />
              <span>{compact ? 'Dictate' : 'Record Voice'}</span>
            </>
          )}
        </button>

        <div className="relative flex-1 min-w-0">
          <textarea
            rows={compact ? 1 : 2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmitForm();
              }
            }}
            dir={inputDir}
            placeholder={
              isListening
                ? 'Listening... your words appear here and run automatically after a pause.'
                : placeholder
            }
            disabled={isWorking}
            className={`w-full rounded-lg border px-4 py-3 text-sm text-[#111827] dark:text-[#F0F3F6] placeholder:text-[#64748B] dark:placeholder:text-[#6B7785] focus:outline-none focus:ring-2 focus:ring-[#0F766E] resize-none ${
              isListening
                ? 'border-[#0F766E] bg-[#F0FDFA] dark:bg-[#0D2624]'
                : 'border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117]'
            } ${inputFont ? `${inputFont} text-base leading-relaxed` : ''}`}
          />
        </div>

        <button
          type="submit"
          disabled={isWorking || isListening || !text.trim()}
          className="flex items-center justify-center gap-2 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-white dark:bg-[#1E2530] hover:bg-[#F1F3F6] dark:hover:bg-[#262F3D] px-4 py-3 text-sm font-medium text-[#111827] dark:text-[#F0F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[48px] disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {isWorking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>{isWorking ? 'Processing...' : submitLabel}</span>
        </button>
      </form>

      {error && (
        <p className="mt-3 text-xs text-[#B91C1C] dark:text-[#F87171]" role="alert">
          {error}
        </p>
      )}

      {examples.length > 0 && (
        <div className="mt-4 pt-3 border-t border-[#ECEFF3] dark:border-[#202731] flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-xs text-[#64748B] dark:text-[#8B97A6] whitespace-nowrap">
            Try:
          </span>
          {examples.map((ex) => {
            const exDir = detectTextDirection(ex.text, ex.lang);
            const exFont = getScriptFontClass(ex.label, ex.lang);
            return (
              <button
                key={ex.label}
                type="button"
                disabled={isWorking || isListening}
                onClick={() => {
                  setText(ex.text);
                  void runGeneration(ex.text);
                }}
                className={`text-xs text-[#0F766E] dark:text-[#5EEAD4] hover:underline text-left cursor-pointer disabled:opacity-50 ${
                  exFont ? `${exFont} text-[13px] leading-snug` : ''
                }`}
                dir={exDir}
              >
                {ex.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
