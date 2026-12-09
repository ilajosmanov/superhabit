import Storage from 'expo-sqlite/kv-store';

export type Intro = 'welcome' | 'challenges';

const key = (intro: Intro) => `intro_seen_${intro}`;

export const introSeen = (intro: Intro) => Storage.getItemSync(key(intro)) !== null;

export const keepIntroSeen = (intro: Intro) => Storage.setItemSync(key(intro), 'yes');
