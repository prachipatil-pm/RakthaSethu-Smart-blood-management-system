import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enTranslation from './locales/en/translation.json';
import knTranslation from './locales/kn/translation.json';
import hiTranslation from './locales/hi/translation.json';
import teTranslation from './locales/te/translation.json';
import taTranslation from './locales/ta/translation.json';
import mlTranslation from './locales/ml/translation.json';
import mrTranslation from './locales/mr/translation.json';
import type { LanguageCode } from './types/raktasetu.ts';

export const LANGUAGE_STORAGE_KEY = 'raktasetu_language';

export interface LanguageOption {
  code: LanguageCode;
  nativeLabel: string;
  englishName: string;
  shortLabel: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeLabel: 'English', englishName: 'English', shortLabel: 'EN' },
  { code: 'kn', nativeLabel: 'ಕನ್ನಡ', englishName: 'Kannada', shortLabel: 'KN' },
  { code: 'hi', nativeLabel: 'हिंदी', englishName: 'Hindi', shortLabel: 'HI' },
  { code: 'te', nativeLabel: 'తెలుగు', englishName: 'Telugu', shortLabel: 'TE' },
  { code: 'ta', nativeLabel: 'தமிழ்', englishName: 'Tamil', shortLabel: 'TA' },
  { code: 'ml', nativeLabel: 'മലയാളം', englishName: 'Malayalam', shortLabel: 'ML' },
  { code: 'mr', nativeLabel: 'मराठी', englishName: 'Marathi', shortLabel: 'MR' },
];

export function isSupportedLanguage(value: string | null | undefined): value is LanguageCode {
  return SUPPORTED_LANGUAGES.some((l) => l.code === value);
}

function getInitialLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isSupportedLanguage(saved)) return saved;
  } catch {
    // Ignore storage read errors
  }
  return 'en';
}

const initialLng = getInitialLanguage();

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: enTranslation },
    kn: { translation: knTranslation },
    hi: { translation: hiTranslation },
    te: { translation: teTranslation },
    ta: { translation: taTranslation },
    ml: { translation: mlTranslation },
    mr: { translation: mrTranslation },
  },
  lng: initialLng,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
  returnEmptyString: false,
});

if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLng;
}

i18n.on('languageChanged', (lng) => {
  if (isSupportedLanguage(lng)) {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
    } catch {
      // Ignore storage write errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lng;
    }
  }
});

export default i18n;
