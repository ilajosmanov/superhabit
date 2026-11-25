import * as Speech from 'expo-speech';
import i18next, { t } from 'i18next';
import { fromCallback } from 'xstate';

import { LANGUAGES, type Language } from '@/i18n/resources';
import { coachVoiceChoice } from '@/storage/coach-voice';

import { phoneVoices, speechLanguage } from './phone-voices';
import { VOICE_TAGS, voiceFor } from './voice';
import { coachVoices, keptVoice } from './voices';

type SayEvent = { type: 'say'; text: string };

const told = new Set<Language>();

export const coachLanguage = (): Language =>
  LANGUAGES.find((known) => known === i18next.resolvedLanguage) ?? 'en';

export const speech = fromCallback<SayEvent>(({ receive, sendBack }) => {
  const language = coachLanguage();
  let tag: string | null = VOICE_TAGS[language];
  let voice: string | undefined;
  let live = true;
  phoneVoices().then(
    (voices) => {
      const chosen = keptVoice(coachVoices(language, voices), coachVoiceChoice(language));
      voice = chosen?.id;
      tag = chosen?.tag ?? voiceFor(language, voices);
      if (tag !== null || !live || told.has(language)) return;
      told.add(language);
      sendBack({ type: 'say', text: t('coach:noVoice') });
    },
    () => {},
  );
  receive(({ text }) => {
    if (tag === null) return;
    void Speech.stop();
    Speech.speak(text, {
      language: speechLanguage(tag),
      voice,
      rate: 1.1,
      useApplicationAudioSession: false,
    });
  });
  return () => {
    live = false;
    void Speech.stop();
  };
});
