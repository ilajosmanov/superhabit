import * as Speech from 'expo-speech';
import i18next, { t } from 'i18next';
import { fromCallback } from 'xstate';

import { LANGUAGES, type Language } from '@/i18n/resources';

import { VOICE_TAGS, voiceFor } from './voice';

type SayEvent = { type: 'say'; text: string };

const told = new Set<Language>();

export const speech = fromCallback<SayEvent>(({ receive, sendBack }) => {
  const language = LANGUAGES.find((known) => known === i18next.resolvedLanguage) ?? 'en';
  let voice: string | null = VOICE_TAGS[language];
  let live = true;
  Speech.getAvailableVoicesAsync().then(
    (voices) => {
      voice = voiceFor(language, voices);
      if (voice !== null || !live || told.has(language)) return;
      told.add(language);
      sendBack({ type: 'say', text: t('coach:noVoice') });
    },
    () => {},
  );
  receive(({ text }) => {
    if (voice === null) return;
    void Speech.stop();
    Speech.speak(text, { language: voice, rate: 1.1, useApplicationAudioSession: false });
  });
  return () => {
    live = false;
    void Speech.stop();
  };
});
