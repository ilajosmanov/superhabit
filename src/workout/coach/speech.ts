import * as Speech from 'expo-speech';
import { fromCallback } from 'xstate';

type SayEvent = { type: 'say'; text: string };

/** Speaks each `say` event, cutting off the previous phrase; goes silent when the actor stops. */
export const speech = fromCallback<SayEvent>(({ receive }) => {
  receive(({ text }) => {
    // stop() first so speech never queues behind fast reps.
    void Speech.stop();
    // iOS: the system's own speech session, which ducks music instead of stopping it, as Android's TTS does.
    Speech.speak(text, { language: 'en-US', rate: 1.1, useApplicationAudioSession: false });
  });
  return () => void Speech.stop();
});
