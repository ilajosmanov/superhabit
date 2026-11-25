import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

const speak = vi.fn();
const stop = vi.fn(async () => {});
const voices = vi.fn(async () => [
  {
    identifier: 'com.apple.voice.compact.en-US.Samantha',
    name: 'Samantha',
    language: 'en-US',
    quality: 'Default',
  },
  {
    identifier: 'com.apple.voice.enhanced.en-GB.Daniel',
    name: 'Daniel',
    language: 'en-GB',
    quality: 'Enhanced',
  },
]);
let back: ((state: string) => void) | null = null;

vi.mock('expo-speech', () => ({ speak, stop, getAvailableVoicesAsync: voices }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      back = listener;
      return { remove: () => (back = null) };
    },
  },
}));

const { voicePicker } = await import('./voice-picker');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  speak.mockReset();
});

describe('voicePicker', () => {
  it('lists the language voices, plays one at a time, and stops when the sample ends', async () => {
    const actor = createActor(voicePicker, { input: 'en' }).start();
    await flush();
    const [samantha, daniel] = actor.getSnapshot().context.voices ?? [];
    expect(samantha.name).toBe('Samantha');
    actor.send({ type: 'play', voice: samantha });
    actor.send({ type: 'play', voice: daniel });
    expect(speak.mock.calls.map(([, options]) => options.voice)).toEqual([samantha.id, daniel.id]);
    expect(actor.getSnapshot().context.playing).toBe(daniel);
    speak.mock.calls[1][1].onDone();
    expect(actor.getSnapshot().context.playing).toBeNull();
    actor.stop();
  });

  it('lists again when the app comes back, so a voice downloaded in Settings shows up', async () => {
    const actor = createActor(voicePicker, { input: 'en' }).start();
    await flush();
    voices.mockResolvedValueOnce([]);
    back?.('active');
    await flush();
    expect(actor.getSnapshot().context.voices).toEqual([]);
    actor.stop();
    expect(back).toBeNull();
  });
});
