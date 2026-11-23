import account from './locales/en/account.json';
import challenges from './locales/en/challenges.json';
import coach from './locales/en/coach.json';
import common from './locales/en/common.json';
import exercises from './locales/en/exercises.json';
import league from './locales/en/league.json';
import streak from './locales/en/streak.json';
import suggested from './locales/en/suggested.json';
import workout from './locales/en/workout.json';

export const LANGUAGES = ['en'] as const;
export type Language = (typeof LANGUAGES)[number];

const en = { common, challenges, workout, coach, account, league, streak, exercises, suggested };

export const NAMESPACES = [
  'common',
  'challenges',
  'workout',
  'coach',
  'account',
  'league',
  'streak',
  'exercises',
  'suggested',
] as const;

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
