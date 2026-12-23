import { aiSpeak, aiTranscribe } from './aiClient.ts';

let currentAudio: HTMLAudioElement | null = null;

export function stopActiveAudio() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
}

export async function speakTextWithGemini(
  text: string,
  language: string = 'en',
  voice: string = 'Kore',
): Promise<void> {
  stopActiveAudio();
  const data = await aiSpeak(text, language, voice);
  const mime = data.mimeType || 'audio/wav';
  const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
  currentAudio = audio;
  await new Promise<void>((resolve, reject) => {
    audio.onended = () => {
      if (currentAudio === audio) currentAudio = null;
      resolve();
    };
    audio.onerror = () => {
      if (currentAudio === audio) currentAudio = null;
      reject(new Error('Audio playback failed.'));
    };
    audio.play().catch(reject);
  });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeBlob(
  blob: Blob,
  languageHint: string = 'auto',
): Promise<string> {
  const audioBase64 = await blobToBase64(blob);
  return aiTranscribe(audioBase64, blob.type || 'audio/webm', languageHint);
}

export function pickSupportedMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}
