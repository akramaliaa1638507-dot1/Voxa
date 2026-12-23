export interface LanguageMeta {
  code: string;
  label: string;
  nativeLabel: string;
  bcp47: string;
  dir: 'ltr' | 'rtl';
}

export const GLOBAL_LANGUAGES: LanguageMeta[] = [
  { code: 'auto', label: 'Auto Detect', nativeLabel: 'Auto Detect (All Languages)', bcp47: '', dir: 'ltr' },
  { code: 'en', label: 'English', nativeLabel: 'English', bcp47: 'en-US', dir: 'ltr' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', bcp47: 'ur-PK', dir: 'rtl' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', bcp47: 'ar-SA', dir: 'rtl' },
  { code: 'fa', label: 'Persian', nativeLabel: 'فارسی', bcp47: 'fa-IR', dir: 'rtl' },
  { code: 'ps', label: 'Pashto', nativeLabel: 'پښتو', bcp47: 'ps-AF', dir: 'rtl' },
  { code: 'he', label: 'Hebrew', nativeLabel: 'עברית', bcp47: 'he-IL', dir: 'rtl' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', bcp47: 'hi-IN', dir: 'ltr' },
  { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ', bcp47: 'pa-IN', dir: 'ltr' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', bcp47: 'bn-BD', dir: 'ltr' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', bcp47: 'tr-TR', dir: 'ltr' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', bcp47: 'es-ES', dir: 'ltr' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', bcp47: 'fr-FR', dir: 'ltr' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', bcp47: 'de-DE', dir: 'ltr' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', bcp47: 'pt-BR', dir: 'ltr' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano', bcp47: 'it-IT', dir: 'ltr' },
  { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands', bcp47: 'nl-NL', dir: 'ltr' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский', bcp47: 'ru-RU', dir: 'ltr' },
  { code: 'zh', label: 'Chinese', nativeLabel: '中文', bcp47: 'zh-CN', dir: 'ltr' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語', bcp47: 'ja-JP', dir: 'ltr' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어', bcp47: 'ko-KR', dir: 'ltr' },
  { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia', bcp47: 'id-ID', dir: 'ltr' },
  { code: 'ms', label: 'Malay', nativeLabel: 'Bahasa Melayu', bcp47: 'ms-MY', dir: 'ltr' },
  { code: 'pl', label: 'Polish', nativeLabel: 'Polski', bcp47: 'pl-PL', dir: 'ltr' },
  { code: 'sv', label: 'Swedish', nativeLabel: 'Svenska', bcp47: 'sv-SE', dir: 'ltr' },
];

export const TRANSLATION_TARGET_LANGUAGES: LanguageMeta[] = GLOBAL_LANGUAGES.filter(
  (l) => l.code !== 'auto',
);

const RTL_LANG_CODES = new Set(['ur', 'ar', 'fa', 'ps', 'he', 'sd', 'ug', 'yi']);

export function getLanguageMeta(code?: string): LanguageMeta {
  if (!code) return GLOBAL_LANGUAGES[0];
  const lower = code.toLowerCase().split('-')[0];
  return (
    GLOBAL_LANGUAGES.find((l) => l.code === lower || l.label.toLowerCase() === code.toLowerCase()) ??
    { code: lower, label: code, nativeLabel: code, bcp47: code, dir: RTL_LANG_CODES.has(lower) ? 'rtl' : 'ltr' }
  );
}

export function getLanguageLabel(code?: string): string {
  if (!code || code === 'auto') return 'Auto Detect';
  if (code === 'mixed') return 'Multilingual';
  return getLanguageMeta(code).label;
}

export function isRtlLanguageCode(code?: string): boolean {
  if (!code) return false;
  return RTL_LANG_CODES.has(code.toLowerCase().split('-')[0]);
}

export function isArabicScript(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

export function isUrduScript(text: string): boolean {
  return /[\u0679\u067E\u0686\u0688\u0691\u0698\u06AF\u06BA\u06BE\u06C1\u06CC\u06D2]/.test(text);
}

export function isHebrewScript(text: string): boolean {
  return /[\u0590-\u05FF]/.test(text);
}

export function detectTextDirection(text: string, fallbackLang?: string): 'rtl' | 'ltr' {
  if (!text || !text.trim()) {
    return isRtlLanguageCode(fallbackLang) ? 'rtl' : 'ltr';
  }
  if (isArabicScript(text) || isHebrewScript(text)) return 'rtl';
  return 'ltr';
}

export function getScriptFontClass(text: string, languageCode?: string): string {
  const code = (languageCode || '').toLowerCase();
  if (isUrduScript(text) || (code === 'ur' && isArabicScript(text))) {
    return 'font-urdu';
  }
  return '';
}
