import * as Speech from 'expo-speech';
import { fromCallback } from 'xstate';

type SayEvent = { type: 'say'; text: string };

export const speech = fromCallback<SayEvent>(({ receive }) => {
  receive(({ text }) => {
    void Speech.stop();
    Speech.speak(text, { language: 'en-US', rate: 1.1, useApplicationAudioSession: false });
  });
  return () => void Speech.stop();
});
