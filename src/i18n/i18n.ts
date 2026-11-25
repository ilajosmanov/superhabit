import { getLocales } from 'expo-localization';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import { keepLanguageChoice, languageChoice } from '@/storage/language-choice';

import { translateDays } from './dates';
import { pickLanguage } from './languages';
import { LANGUAGES, OPTIONS, type Language } from './resources';

export { LANGUAGES, type Language };

const wanted = () => pickLanguage(LANGUAGES, languageChoice(), getLocales());

void i18next.use(initReactI18next).init({ ...OPTIONS, lng: wanted() });
const REGION: Partial<Record<string, string>> = { pt: 'pt-PT', es: 'es-ES' };
const localeOf = (language: string) =>
  getLocales().find(({ languageCode }) => languageCode === language)?.languageTag ??
  REGION[language] ??
  (language === 'en' ? undefined : language);
const dates = (language: string) => translateDays(localeOf(language));

dates(i18next.language);
i18next.on('languageChanged', dates);

export const language = (): Language => pickLanguage(LANGUAGES, i18next.language, []);

export const chosenLanguage = (): Language | null =>
  LANGUAGES.find((choice) => choice === languageChoice()) ?? null;

export async function chooseLanguage(choice: Language | null) {
  keepLanguageChoice(choice);
  await i18next.changeLanguage(wanted());
}

export const phoneLanguage = (): Language => pickLanguage(LANGUAGES, null, getLocales());
