import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import type { VideoOutput } from '@/workout/capture/camcorder';
import { body } from '@/exercises/__fixtures__/body';
import { plank } from '@/exercises/__fixtures__/plank';
import {
  challenge,
  disk,
  files,
  finalizer,
  flush,
  LOG,
  modules,
  play,
  reset,
  squat,
  squatTest,
  stops,
  stuck,
  takes,
  video,
} from '@/workout/__fixtures__/session';
import { migrateDatabase } from '@/storage/__fixtures__/database';

vi.mock('expo', () => ({ uuid: { v4: () => crypto.randomUUID() } }));
vi.mock('react-native', () => modules['react-native']);
vi.mock('reprepgo-pose', () => modules['reprepgo-pose']);
vi.mock('reprepgo-gzip-file', () => modules['reprepgo-gzip-file']);
vi.mock('expo-speech', () => modules['expo-speech']);
vi.mock('expo-file-system', () => modules['expo-file-system']);
vi.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: async () => {},
  deactivateKeepAwake: async () => {},
}));
vi.mock('expo-screen-orientation', () => modules['expo-screen-orientation']);
vi.mock('expo-constants', () => modules['expo-constants']);
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

const { workoutSession } = await import('./session');
const { sessionView } = await import('./session-view');

vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => callback(0));
beforeAll(migrateDatabase);
afterEach(reset);

describe('workoutSession filming', () => {
  it('counts without filming when the phone has under 1 GB free, and says so', async () => {
    disk.free = 900 * 1024 ** 2;
    const actor = createActor(workoutSession, { input: { ...LOG, challenge, video } }).start();
    const view = () => sessionView(actor.getSnapshot());
    play(body({}), body({ thigh: 70, shin: 25 }), body({}));
    await flush();
    expect(view()).toMatchObject({ lowSpace: true, filming: false, results: [{ reps: 1 }] });
    expect(takes).toHaveLength(0);
    actor.stop();
  });

  it('stops filming when space runs out mid-session, keeping the takes it has', async () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge, video } }).start();
    const view = () => sessionView(actor.getSnapshot());
    play(body({}));
    await flush();
    play(body({ thigh: 70, shin: 25 }), body({}));
    await flush();
    expect(view().results[0].takes).toHaveLength(1);

    disk.free = 900 * 1024 ** 2; // the first set's video used the space up
    actor.send({ type: 'next' });
    play(plank({ elbow: 170 }));
    await flush();
    play(plank({ elbow: 80 }), plank({ elbow: 170 }));
    await flush();
    expect(view()).toMatchObject({ lowSpace: true, results: [{ reps: 1 }, { reps: 1 }] });
    expect(takes).toHaveLength(1);
    expect(view().results[0].takes).toHaveLength(1);
    actor.stop();
  });

  it('films each set from the start position into its own file and keeps every file on the phone', async () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge, video } }).start();
    const view = () => sessionView(actor.getSnapshot());
    play(body({ thigh: 70, shin: 25 })); // crouched: still waiting, nothing filmed
    await flush();
    expect(takes).toHaveLength(0);

    play(body({})); // standing: counting starts
    await flush();
    expect(view().recording).toBe(true);
    play(body({ thigh: 70, shin: 25 }), body({}));
    expect(view()).toMatchObject({ stage: 'switching', recording: false });
    expect(stops()).toEqual([true]);

    actor.send({ type: 'next' });
    play(plank({ elbow: 170 }));
    await flush();
    play(plank({ elbow: 80 }), plank({ elbow: 170 }));
    expect(view()).toMatchObject({ stage: 'finished', final: false }); // files not final yet
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(2);
    await flush();
    expect(view().final).toBe(true);
    const [squatSet, pushupSet] = view().results;
    const filmed = [...files].filter((file) => file.endsWith('.mp4'));
    expect([...squatSet.takes, ...pushupSet.takes]).toEqual(filmed); // one file each, in order
    expect(filmed).toEqual([
      `document/local/videos/${squatSet.id}-0.mp4`,
      `document/local/videos/${pushupSet.id}-0.mp4`,
    ]);
    actor.send({ type: 'save' });
    actor.stop();
    await flush();
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(2);
  });

  it('drops a file that fails after its set ended from that set', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const actor = createActor(workoutSession, { input: { ...LOG, challenge, video } }).start();
    const view = () => sessionView(actor.getSnapshot());
    play(body({}));
    await flush();
    play(body({ thigh: 70, shin: 25 }), body({}));
    expect(view().stage).toBe('switching');
    expect(view().results[0].takes).toHaveLength(1);
    takes[0].error = new Error('encoder'); // the squat file fails while finalizing
    await flush();
    expect(view().results[0].takes).toEqual([]);

    actor.send({ type: 'next' });
    play(plank({ elbow: 170 }));
    await flush();
    play(plank({ elbow: 80 }), plank({ elbow: 170 }));
    await flush();
    expect(view().results[1].takes).toHaveLength(1);
    actor.stop();
    warn.mockRestore();
  });

  it.each(['switching', 'next set', 'finished'])(
    'lists a take that starts after its set ended, while in %s',
    async (stage) => {
      const actor = createActor(workoutSession, { input: { ...LOG, challenge, video } }).start();
      try {
        play(body({}));
        for (let i = 0; i < 50 && !takes.length; i++) await Promise.resolve();
        expect(takes).toHaveLength(1);
        squat();
        if (stage === 'next set') actor.send({ type: 'next' });
        if (stage === 'finished') actor.send({ type: 'end' });
        const view = () => sessionView(actor.getSnapshot());
        const setId = view().results[0].id;
        expect(view().results[0].takes).toEqual([]);

        await flush();

        const uri = `document/local/videos/${setId}-0.mp4`;
        expect(files.has(uri)).toBe(true);
        expect(view().results[0].takes).toEqual([uri]);
        expect(view().recording).toBe(false);
        if (stage === 'next set') {
          actor.send({ type: 'end' });
          expect(view().results[1].takes).toEqual([]);
        }
      } finally {
        actor.stop();
        await flush();
      }
    },
  );

  it('ignores a late start for a set replaced by Restart', async () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    try {
      play(body({}));
      for (let i = 0; i < 50 && !takes.length; i++) await Promise.resolve();
      expect(takes).toHaveLength(1);
      actor.send({ type: 'pause' });
      actor.send({ type: 'restart' });
      await flush();
      actor.send({ type: 'end' });
      expect(sessionView(actor.getSnapshot()).results[0].takes).toEqual([]);
    } finally {
      actor.stop();
      await flush();
    }
  });

  it('tries the remaining videos on Discard when one deletion fails, leaving other sets alone', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    const setId = actor.getSnapshot().context.setId;
    play(body({}));
    await flush();
    actor.send({ type: 'pause' });
    actor.send({ type: 'resume' });
    play(body({}));
    await flush();
    actor.send({ type: 'end' });
    await flush();
    const failed = `document/local/videos/${setId}-0.mp4`;
    const other = `document/local/videos/${setId}-other-0.mp4`;
    files.add(other);
    stuck.add(failed);
    actor.send({ type: 'discard' });
    expect(sessionView(actor.getSnapshot()).left).toBe(true);
    expect(files).toEqual(new Set([failed, other]));
    expect(warn).toHaveBeenCalledWith(
      '[camcorder] could not delete a recording',
      expect.any(Error),
    );
    actor.stop();
    warn.mockRestore();
  });

  it('marks the results final as soon as it finishes without a video output', () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    squat();
    expect(sessionView(actor.getSnapshot()).final).toBe(false);
    actor.send({ type: 'end' });
    expect(sessionView(actor.getSnapshot())).toMatchObject({ stage: 'finished', final: true });
    actor.stop();
  });

  it('cuts the take on pause, films again once back in position and keeps both files in the set', async () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    const view = () => sessionView(actor.getSnapshot());
    play(body({}));
    await flush();
    expect(view().recording).toBe(true);
    actor.send({ type: 'pause' });
    expect(view().recording).toBe(false);
    expect(stops()).toEqual([true]);
    actor.send({ type: 'resume' });
    await flush();
    expect(view()).toMatchObject({ waiting: true, recording: false }); // the waiting screen
    expect(takes).toHaveLength(1);
    play(body({}));
    await flush();
    expect(view().recording).toBe(true);
    expect(stops()).toEqual([true, false]);
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(2);
    actor.send({ type: 'end' });
    expect(view().results[0].takes).toHaveLength(2);
    actor.send({ type: 'save' });
    actor.stop();
    expect(takes[1].stopped).toBe(true);
    await flush();
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(2);
  });

  it('starts a take only once the previous file is final, even on a quick pause and resume', async () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    play(body({}));
    await flush();
    actor.send({ type: 'pause' });
    actor.send({ type: 'resume' });
    play(body({})); // rolls while the first file is still being written
    await flush();
    expect(sessionView(actor.getSnapshot()).recording).toBe(true);
    expect(takes.map((t) => t.afterFinal)).toEqual([true, true]);
    actor.stop();
  });

  it('keeps a file that appears after leaving', async () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    play(body({}));
    for (let i = 0; i < 50 && !takes.length; i++) await Promise.resolve(); // starting, no file yet
    actor.send({ type: 'end' });
    actor.send({ type: 'save' });
    actor.stop();
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(0);
    await flush(); // the file appears, is finalized, then kept
    expect(takes).toMatchObject([{ final: true }]);
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(1);
  });

  it('cleans up only its own files when it finalizes after the next session started', async () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    play(body({}));
    await flush();
    const slow: (() => void)[] = [];
    finalizer.held = slow; // CameraX is slow to finalize this session's file
    actor.send({ type: 'end' });
    actor.stop();
    finalizer.held = null;

    const next = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    play(body({}));
    await flush();
    expect(sessionView(next.getSnapshot()).recording).toBe(true);
    slow.forEach((final) => final());
    await flush();
    expect(takes.map((t) => t.final)).toEqual([true, false]);
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(1); // the next session's take
    next.stop();
  });

  it('leaves a failed file out of its set, and keeps one the OS ended early', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    const view = () => sessionView(actor.getSnapshot());
    play(body({}));
    await flush();
    squat();
    takes[0].end(new Error('encoder')); // the encoder fails: the file is unusable
    await flush();
    expect(view()).toMatchObject({ recording: false, attempts: [{ counted: true, cue: null }] });
    actor.send({ type: 'end' });
    await flush();
    expect(view().results[0].takes).toEqual([]);
    actor.stop();
    await flush();

    const ended = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    play(body({}));
    await flush();
    squat();
    takes[1].end(); // the OS finalizes the file early, e.g. on backgrounding
    await flush();
    expect(sessionView(ended.getSnapshot()).recording).toBe(false);
    squat();
    ended.send({ type: 'end' });
    await flush();
    expect(sessionView(ended.getSnapshot()).results[0].takes).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith('[camcorder] recording failed', expect.any(Error));
    ended.stop();
    warn.mockRestore();
  });

  it('wraps up without waiting on takes that never start once the camera drops video', async () => {
    let starts = 0;
    // An unbound output: the recorder is created, but its recording never starts.
    const unbound: VideoOutput = {
      createRecorder: async () => ({
        recordedDuration: 0,
        startRecording: () => {
          starts++;
          return new Promise(() => {});
        },
        stopRecording: async () => {},
      }),
    };
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video: unbound },
    }).start();
    play(body({}));
    await flush();
    expect(starts).toBe(1);
    expect(sessionView(actor.getSnapshot()).filming).toBe(true);
    actor.send({ type: 'videoLost' });
    expect(sessionView(actor.getSnapshot()).filming).toBe(false);
    actor.send({ type: 'pause' });
    actor.send({ type: 'resume' });
    play(body({})); // rolls again: a no-op now
    squat();
    actor.send({ type: 'end' });
    await flush();
    expect(starts).toBe(1);
    expect(sessionView(actor.getSnapshot())).toMatchObject({
      stage: 'finished',
      results: [{ reps: 1 }],
      filming: false,
      final: true,
    });
    actor.stop();
  });

  it('deletes the file of a given-up take whose start lands after the session left', async () => {
    let begin = () => {};
    let finish = () => {};
    // The start is in flight when the output drops; it resolves only after cleanup ran.
    const late: VideoOutput = {
      createRecorder: async ({ filePath = '' }) => ({
        recordedDuration: 0,
        startRecording: (onFinished) =>
          new Promise<void>((resolve) => {
            begin = () => {
              files.add(filePath);
              finish = () => onFinished(filePath);
              resolve();
            };
          }),
        stopRecording: async () => finish(),
      }),
    };
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video: late },
    }).start();
    play(body({}));
    await flush();
    actor.send({ type: 'videoLost' });
    actor.send({ type: 'end' });
    await flush();
    actor.stop();
    await flush();
    begin(); // the recording starts after all, writes its file, and is stopped at once
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(1);
    await flush();
    expect([...files].filter((file) => file.endsWith('.mp4')).length).toBe(0);
  });

  it('counts as before when the camera cannot record', async () => {
    const broken: VideoOutput = { createRecorder: () => Promise.reject(new Error('unbound')) };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video: broken },
    }).start();
    play(body({}));
    await flush();
    squat();
    actor.send({ type: 'end' });
    await flush();
    expect(sessionView(actor.getSnapshot())).toMatchObject({
      stage: 'finished',
      results: [{ reps: 1, takes: [] }],
      recording: false,
    });
    expect(warn).toHaveBeenCalled();
    actor.stop();
    warn.mockRestore();
  });
});
