import account from './locales/en/account.json';
import challenges from './locales/en/challenges.json';
import coach from './locales/en/coach.json';
import common from './locales/en/common.json';
import exercises from './locales/en/exercises.json';
import league from './locales/en/league.json';
import streak from './locales/en/streak.json';
import suggested from './locales/en/suggested.json';
import workout from './locales/en/workout.json';
import esAccount from './locales/es/account.json';
import esChallenges from './locales/es/challenges.json';
import esCoach from './locales/es/coach.json';
import esCommon from './locales/es/common.json';
import esExercises from './locales/es/exercises.json';
import esLeague from './locales/es/league.json';
import esStreak from './locales/es/streak.json';
import esSuggested from './locales/es/suggested.json';
import esWorkout from './locales/es/workout.json';
import ptAccount from './locales/pt/account.json';
import ptChallenges from './locales/pt/challenges.json';
import ptCoach from './locales/pt/coach.json';
import ptCommon from './locales/pt/common.json';
import ptExercises from './locales/pt/exercises.json';
import ptLeague from './locales/pt/league.json';
import ptStreak from './locales/pt/streak.json';
import ptSuggested from './locales/pt/suggested.json';
import ptWorkout from './locales/pt/workout.json';
import deAccount from './locales/de/account.json';
import deChallenges from './locales/de/challenges.json';
import deCoach from './locales/de/coach.json';
import deCommon from './locales/de/common.json';
import deExercises from './locales/de/exercises.json';
import deLeague from './locales/de/league.json';
import deStreak from './locales/de/streak.json';
import deSuggested from './locales/de/suggested.json';
import deWorkout from './locales/de/workout.json';
import frAccount from './locales/fr/account.json';
import frChallenges from './locales/fr/challenges.json';
import frCoach from './locales/fr/coach.json';
import frCommon from './locales/fr/common.json';
import frExercises from './locales/fr/exercises.json';
import frLeague from './locales/fr/league.json';
import frStreak from './locales/fr/streak.json';
import frSuggested from './locales/fr/suggested.json';
import frWorkout from './locales/fr/workout.json';
import ukAccount from './locales/uk/account.json';
import ukChallenges from './locales/uk/challenges.json';
import ukCoach from './locales/uk/coach.json';
import ukCommon from './locales/uk/common.json';
import ukExercises from './locales/uk/exercises.json';
import ukLeague from './locales/uk/league.json';
import ukStreak from './locales/uk/streak.json';
import ukSuggested from './locales/uk/suggested.json';
import ukWorkout from './locales/uk/workout.json';

export const LANGUAGES = ['en', 'es', 'pt', 'de', 'fr', 'uk'] as const;
export type Language = (typeof LANGUAGES)[number];

const en = { common, challenges, workout, coach, account, league, streak, exercises, suggested };
const es = {
  common: esCommon,
  challenges: esChallenges,
  workout: esWorkout,
  coach: esCoach,
  account: esAccount,
  league: esLeague,
  streak: esStreak,
  exercises: esExercises,
  suggested: esSuggested,
};
const pt = {
  common: ptCommon,
  challenges: ptChallenges,
  workout: ptWorkout,
  coach: ptCoach,
  account: ptAccount,
  league: ptLeague,
  streak: ptStreak,
  exercises: ptExercises,
  suggested: ptSuggested,
};
const de = {
  common: deCommon,
  challenges: deChallenges,
  workout: deWorkout,
  coach: deCoach,
  account: deAccount,
  league: deLeague,
  streak: deStreak,
  exercises: deExercises,
  suggested: deSuggested,
};
const fr = {
  common: frCommon,
  challenges: frChallenges,
  workout: frWorkout,
  coach: frCoach,
  account: frAccount,
  league: frLeague,
  streak: frStreak,
  exercises: frExercises,
  suggested: frSuggested,
};
const uk = {
  common: ukCommon,
  challenges: ukChallenges,
  workout: ukWorkout,
  coach: ukCoach,
  account: ukAccount,
  league: ukLeague,
  streak: ukStreak,
  exercises: ukExercises,
  suggested: ukSuggested,
};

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

export const resources = { en, es, pt, de, fr, uk } satisfies Record<Language, object>;

export const OPTIONS = {
  resources,
  fallbackLng: 'en',
  supportedLngs: LANGUAGES,
  ns: NAMESPACES,
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  initAsync: false,
} as const;
