import { getLocales } from 'expo-localization';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import { keepLanguageChoice, languageChoice } from '@/storage/language-choice';

import { pickLanguage } from './languages';
import common from './locales/en/common.json';

export const LANGUAGES = ['en'] as const;
export type Language = (typeof LANGUAGES)[number];

const resources: Record<Language, { common: typeof common }> = { en: { common } };

const wanted = () => pickLanguage(LANGUAGES, languageChoice(), getLocales());

void i18next.use(initReactI18next).init({
  resources,
  lng: wanted(),
  fallbackLng: 'en',
  supportedLngs: LANGUAGES,
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  initAsync: false,
});

export const language = (): Language => pickLanguage(LANGUAGES, i18next.language, []);

export const chosenLanguage = (): Language | null =>
  LANGUAGES.find((choice) => choice === languageChoice()) ?? null;

export function chooseLanguage(choice: Language | null) {
  keepLanguageChoice(choice);
  void i18next.changeLanguage(wanted());
}
