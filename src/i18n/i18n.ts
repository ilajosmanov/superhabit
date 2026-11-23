import { getLocales } from 'expo-localization';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import { keepLanguageChoice, languageChoice } from '@/storage/language-choice';

import { pickLanguage } from './languages';
import { LANGUAGES, OPTIONS, type Language } from './resources';

export { LANGUAGES, type Language };

const wanted = () => pickLanguage(LANGUAGES, languageChoice(), getLocales());

void i18next.use(initReactI18next).init({ ...OPTIONS, lng: wanted() });

export const language = (): Language => pickLanguage(LANGUAGES, i18next.language, []);

export const chosenLanguage = (): Language | null =>
  LANGUAGES.find((choice) => choice === languageChoice()) ?? null;

export function chooseLanguage(choice: Language | null) {
  keepLanguageChoice(choice);
  void i18next.changeLanguage(wanted());
}
