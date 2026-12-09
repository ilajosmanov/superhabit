import Storage from 'expo-sqlite/kv-store';

export type Intro = 'welcome' | 'challenges';

const keys: Record<Intro, string> = {
  welcome: 'welcome_seen',
  challenges: 'intro_seen_challenges',
};

export const introSeen = (intro: Intro) => Storage.getItemSync(keys[intro]) !== null;

export const keepIntroSeen = (intro: Intro) => Storage.setItemSync(keys[intro], 'yes');
