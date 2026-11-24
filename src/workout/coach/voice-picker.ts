import * as Speech from 'expo-speech';
import { t } from 'i18next';
import { assign, fromCallback, fromPromise, setup } from 'xstate';

import type { Language } from '@/i18n/resources';
import { appAway } from '@/workout/session/app-away';

import { phoneVoices, speechLanguage } from './phone-voices';
import { coachVoices, type CoachVoice } from './voices';

type PickerEvent =
  | { type: 'play'; voice: CoachVoice }
  | { type: 'stop' }
  | { type: 'done' }
  | { type: 'away' }
  | { type: 'back' };

type Context = { language: Language; voices: CoachVoice[] | null; playing: CoachVoice | null };

export const sampleLine = () =>
  `${t('coach:keepGoing', { count: 3 })}. ${t('coach:setDoneRest', { done: '10' })}`;

const listed = fromPromise<CoachVoice[], Language>(async ({ input }) =>
  coachVoices(input, await phoneVoices()),
);

const preview = fromCallback<PickerEvent, CoachVoice | null>(({ input, sendBack }) => {
  void Speech.stop();
  if (input === null) return () => {};
  Speech.speak(sampleLine(), {
    voice: input.id,
    language: speechLanguage(input.tag),
    rate: 1.1,
    useApplicationAudioSession: false,
    onDone: () => sendBack({ type: 'done' }),
    onStopped: () => sendBack({ type: 'done' }),
    onError: () => sendBack({ type: 'done' }),
  });
  return () => void Speech.stop();
});

export const voicePicker = setup<
  Context,
  PickerEvent,
  { listed: typeof listed; preview: typeof preview; away: typeof appAway },
  {},
  {},
  {},
  never,
  string,
  Language
>({
  actors: { listed, preview, away: appAway },
}).createMachine({
  id: 'voicePicker',
  context: ({ input }) => ({ language: input, voices: null, playing: null }),
  invoke: { src: 'away' },
  initial: 'listing',
  on: { back: '.listing' },
  states: {
    listing: {
      invoke: {
        src: 'listed',
        input: ({ context }) => context.language,
        onDone: { target: 'ready', actions: assign({ voices: ({ event }) => event.output }) },
        onError: {
          target: 'ready',
          actions: assign({ voices: ({ context }) => context.voices ?? [] }),
        },
      },
    },
    ready: {
      initial: 'quiet',
      states: {
        quiet: { entry: assign({ playing: null }) },
        playing: {
          invoke: { src: 'preview', input: ({ context }) => context.playing },
          on: { stop: 'quiet', done: 'quiet', away: 'quiet' },
        },
      },
      on: {
        play: {
          target: '.playing',
          reenter: true,
          actions: assign({ playing: ({ event }) => event.voice }),
        },
      },
    },
  },
});
