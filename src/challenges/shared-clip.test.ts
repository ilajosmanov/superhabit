import { describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import { makeMarked } from './marked-clip';
import { shareClip } from './shared-clip';

// The native boundaries: the Skia export and the share sheet.
vi.mock('./marked-clip', () => ({ makeMarked: vi.fn() }));
vi.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: vi.fn() }));
vi.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibilityWithOptions: vi.fn() },
}));
const { shareAsync } = await import('expo-sharing');

const TAKE = 'file:///documents/local/videos/set-1-0.mov';
const settle = () => new Promise((resolve) => setTimeout(resolve));

/** A make that waits for the test: `progress`, `finish` or `fail`; `signal` is what the machine aborts. */
function pendingMake() {
  const make: {
    signal?: AbortSignal;
    progress?: (done: number) => void;
    finish?: (uri: string) => void;
    fail?: (error: Error) => void;
  } = {};
  vi.mocked(makeMarked).mockImplementation(
    (_path, signal, onDone) =>
      new Promise((resolve, reject) => {
        Object.assign(make, { signal, progress: onDone, finish: resolve, fail: reject });
      }),
  );
  return make;
}

describe('sharing a take', () => {
  it('sends a paid take as filmed, without making a marked one', async () => {
    const actor = createActor(shareClip).start();
    actor.send({ type: 'share', path: TAKE, marked: false });
    await settle();
    expect(makeMarked).not.toHaveBeenCalled();
    expect(shareAsync).toHaveBeenCalledWith(
      TAKE,
      expect.objectContaining({ mimeType: 'video/quicktime' }),
    );
    expect(actor.getSnapshot().value).toBe('idle');
  });

  it('sends a free take only once the marked one is made, with its progress meanwhile', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send({ type: 'share', path: TAKE, marked: true });
    make.progress?.(0.4);
    expect(actor.getSnapshot().context.done).toBe(0.4);
    // The share button is off while it is made: a second press does nothing.
    actor.send({ type: 'share', path: TAKE, marked: true });
    expect(makeMarked).toHaveBeenCalledTimes(1);
    expect(shareAsync).not.toHaveBeenCalled();

    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(shareAsync).toHaveBeenCalledWith(
      'file:///cache/shared/1.mp4',
      expect.objectContaining({ mimeType: 'video/mp4' }),
    );
    expect(actor.getSnapshot().value).toBe('idle');
  });

  it('cancels the make when the viewer closes, and shares nothing', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send({ type: 'share', path: TAKE, marked: true });
    actor.stop();
    expect(make.signal?.aborted).toBe(true);
    make.fail?.(new Error('aborted'));
    await settle();
    expect(shareAsync).not.toHaveBeenCalled();
  });

  it('says a failed make failed, shares nothing, and lets you try again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send({ type: 'share', path: TAKE, marked: true });
    make.fail?.(new Error('no encoder'));
    await settle();
    expect(actor.getSnapshot().context.failed).toBe(true);
    expect(shareAsync).not.toHaveBeenCalled();

    actor.send({ type: 'share', path: TAKE, marked: true });
    expect(actor.getSnapshot().context.failed).toBe(false);
    expect(makeMarked).toHaveBeenCalledTimes(2);
  });
});
