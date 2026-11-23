import challenges from './locales/en/challenges.json';
import common from './locales/en/common.json';

export const LANGUAGES = ['en'] as const;
export type Language = (typeof LANGUAGES)[number];

const en = { common, challenges };

export const NAMESPACES = ['common', 'challenges'] as const;

export const resources: Record<Language, typeof en> = { en };

export const OPTIONS = {
  resources,
  fallbackLng: 'en',
  supportedLngs: LANGUAGES,
  ns: NAMESPACES,
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  initAsync: false,
} as const;
