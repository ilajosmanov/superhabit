import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { Joint } from 'reprepgo-pose/joints';
import { createActor } from 'xstate';

import { MAX, seconds } from '@/workout/plan/plan';
import { EXERCISES } from '@/exercises/registry';
import { body } from '@/exercises/__fixtures__/body';
import { plank } from '@/exercises/__fixtures__/plank';
import {
  challenge,
  feetOut,
  flush,
  frames,
  halfSquat,
  headOut,
  hold,
  LOG,
  modules,
  NOW,
  plan,
  play,
  reset,
  speak,
  spoken,
  squat,
  squatTest,
  takes,
  video,
  voices,
} from '@/workout/__fixtures__/session';
import { migrateDatabase } from '@/storage/__fixtures__/database';
import { keepCoachVoiceChoice } from '@/storage/coach-voice';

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
const { sessionView, sessionLayout } = await import('./session-view');

vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => callback(0));
beforeAll(migrateDatabase);
afterEach(reset);

describe('workoutSession inside a set: frames, reps, pause, coaching, framing, camera flip', () => {
  it('keeps the squat test open-ended, speaks each rep and hands every frame to the screen', () => {
    const onPose = vi.fn();
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, onPose },
    }).start();
    const before = frames;
    squat();
    squat();
    expect(onPose).toHaveBeenCalledTimes(frames - before);
    expect(spoken()).toEqual(['Go', '1', '2']);
    expect(sessionView(actor.getSnapshot())).toMatchObject({
      stage: 'counting',
      name: 'squats',
      reps: 2,
      target: Infinity,
      sets: 1,
    });
    actor.send({ type: 'end' });
    expect(sessionView(actor.getSnapshot()).results[0].stats).toMatch(/^\d+° · .*↓ .*↑$/);
    actor.stop();
  });

  it('hands the measured angle, depth so far and joints with every frame', () => {
    const onPose = vi.fn();
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, onPose },
    }).start();
    play(body({ thigh: 70, shin: 25 }));
    expect(onPose.mock.lastCall?.[1]).toMatchObject({ lowest: null });
    play(body({}), body({ thigh: 70, shin: 25 }));
    const live = onPose.mock.lastCall?.[1];
    expect(live.angle).toBeCloseTo(85, 0);
    expect(live.lowest).toBeCloseTo(85, 0);
    expect(live.joints).toEqual([Joint.LEFT_HIP, Joint.LEFT_KNEE, Joint.LEFT_ANKLE]);
    actor.stop();
  });

  it('pauses, resumes, restarts and ends a set, timing only while counting', () => {
    vi.useFakeTimers({ now: NOW });
    const actor = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    const view = () => sessionView(actor.getSnapshot());
    vi.advanceTimersByTime(2000);
    squat();
    expect(view()).toMatchObject({ stage: 'counting', reps: 1, elapsedS: 2 });

    actor.send({ type: 'pause' });
    vi.advanceTimersByTime(5000);
    squat();
    expect(view()).toMatchObject({ stage: 'paused', reps: 1, elapsedS: 2 });

    actor.send({ type: 'resume' });
    vi.advanceTimersByTime(1000);
    squat();
    expect(view()).toMatchObject({ stage: 'counting', reps: 2, elapsedS: 3 });

    actor.send({ type: 'pause' });
    actor.send({ type: 'restart' });
    expect(view()).toMatchObject({ stage: 'counting', reps: 0, attempts: [], call: null });
    squat();
    actor.send({ type: 'end' });
    vi.advanceTimersByTime(5000);
    expect(view()).toMatchObject({
      stage: 'finished',
      elapsedS: 3,
      reachedEnd: false,
      results: [{ exercise: 'squat', goal: MAX, reps: 1, noReps: 0 }],
    });
    expect(view().results[0].attempts).toHaveLength(1);
    actor.stop();
  });

  it('drops the rep in progress on pause, so resuming needs the start position again', () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    play(body({}));
    const before = sessionLayout(actor.getSnapshot());
    play(body({ thigh: 70, shin: 25 }));
    expect(sessionLayout(actor.getSnapshot())).toEqual(before);
    actor.send({ type: 'pause' });
    actor.send({ type: 'resume' });
    expect(sessionView(actor.getSnapshot()).waiting).toBe(true);
    play(body({}));
    expect(sessionView(actor.getSnapshot())).toMatchObject({
      reps: 0,
      waiting: false,
      attempts: [],
    });
    expect(spoken()).toEqual(['Go', 'Go']);
    actor.stop();
  });

  it('keeps each finished set and the partial one on end', () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge } }).start();
    squat();
    expect(sessionView(actor.getSnapshot()).results).toMatchObject([
      { exercise: 'squat', reps: 1 },
    ]);
    actor.send({ type: 'next' });
    actor.send({ type: 'end' });
    expect(sessionView(actor.getSnapshot())).toMatchObject({
      stage: 'finished',
      reachedEnd: false,
      results: [
        { exercise: 'squat', reps: 1, attempts: [{ counted: true }] },
        { exercise: 'pushup', reps: 0, attempts: [], stats: null },
      ],
    });
    actor.stop();
  });

  it('calls and flashes each rep and no-rep', () => {
    vi.useFakeTimers({ now: NOW });
    const actor = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    const view = () => sessionView(actor.getSnapshot());
    expect(view()).toMatchObject({ call: null, flash: null, gauge: EXERCISES.squat.gauge });
    squat();
    expect(view()).toMatchObject({
      flash: 'rep',
      call: { counted: true },
      attempts: [{ counted: true }],
    });
    expect(view().call?.depth).toBeCloseTo(85, 0);
    vi.advanceTimersByTime(600);
    expect(view()).toMatchObject({ flash: null, call: { counted: true } });

    halfSquat();
    expect(view()).toMatchObject({
      flash: 'noRep',
      call: { counted: false, cue: 'Go deeper' },
      attempts: [{ counted: true }, { counted: false }],
    });
    vi.advanceTimersByTime(999);
    expect(view().flash).toBe('noRep');
    vi.advanceTimersByTime(1);
    expect(view().flash).toBeNull();
    actor.stop();
  });

  it('flashes and speaks a hold break without adding an attempt', () => {
    vi.useFakeTimers({ now: NOW });
    const actor = createActor(workoutSession, {
      input: {
        ...LOG,
        challenge: plan({ exercise: 'plank', goal: seconds(60) }),
      },
    }).start();
    const view = () => sessionView(actor.getSnapshot());
    expect(view().started).toBe(false);
    hold(5000, plank({}));
    hold(1000, plank({ sag: 40 }));
    expect(view()).toMatchObject({
      stage: 'counting',
      flash: 'noRep',
      attempts: [],
      caption: 'Keep your body straight',
      started: true,
    });
    vi.advanceTimersByTime(1000);
    expect(view().flash).toBeNull();
    hold(500, plank({}));
    expect(spoken()).toEqual(['Go', 'Keep your body straight']);
    actor.send({ type: 'end' });
    expect(view().results).toMatchObject([{ exercise: 'plank', noReps: 1, attempts: [] }]);
    actor.stop();
  });

  it('says the cue once when a bad position is held between reps, without a failed rep', () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: plan({ exercise: 'pushup', goal: MAX }) },
    }).start();
    hold(1000, plank({ elbow: 170 }));
    hold(500, plank({ elbow: 170, kneeling: true }));
    hold(1000, plank({ elbow: 170 }));
    expect(spoken()).toEqual(['Go']);
    hold(3000, plank({ elbow: 170, kneeling: true }));
    hold(1500, plank({ elbow: 170 }));
    expect(spoken()).toEqual(['Go', 'Knees off the floor']);
    expect(sessionView(actor.getSnapshot())).toMatchObject({ reps: 0, attempts: [] });
    actor.stop();
  });

  it('says a failed rep cue once while that position is held, and again after a pause', () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: plan({ exercise: 'pushup', goal: MAX }) },
    }).start();
    hold(1000, plank({ elbow: 170 }));
    hold(600, plank({ elbow: 80, kneeling: true }));
    hold(2000, plank({ elbow: 170, kneeling: true }));
    expect(spoken()).toEqual(['Go', 'Knees off the floor']);
    const failed = [{ counted: false, cue: 'Knees off the floor' }];
    expect(sessionView(actor.getSnapshot()).attempts).toMatchObject(failed);
    actor.send({ type: 'pause' });
    actor.send({ type: 'resume' });
    hold(300, plank({ elbow: 170 }));
    hold(2000, plank({ elbow: 170, kneeling: true }));
    expect(spoken()).toEqual(['Go', 'Knees off the floor', 'Knees off the floor']);
    expect(sessionView(actor.getSnapshot()).attempts).toMatchObject(failed);
    actor.stop();
  });

  it('captions every phrase but speaks none while muted', () => {
    vi.useFakeTimers({ now: NOW });
    const actor = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    const view = () => sessionView(actor.getSnapshot());
    actor.send({ type: 'toggleVoice' });
    squat();
    expect(speak).not.toHaveBeenCalled();
    expect(view()).toMatchObject({ muted: true, caption: '1' });
    vi.advanceTimersByTime(2999);
    expect(view().caption).toBe('1');
    vi.advanceTimersByTime(1);
    expect(view().caption).toBeNull();
    actor.send({ type: 'toggleVoice' });
    squat();
    expect(spoken()).toEqual(['2']);
    actor.stop();
  });

  it('captions instead of speaking, and says so once, when the phone has no voice', async () => {
    voices.mockResolvedValue([{ language: 'de-DE' }]);
    const notice = 'This phone has no voice for this language, so the coach shows captions only.';
    const first = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    await flush();
    expect(sessionView(first.getSnapshot()).caption).toBe(notice);
    squat();
    expect(speak).not.toHaveBeenCalled();
    expect(sessionView(first.getSnapshot()).caption).toBe('1');
    first.stop();
    const second = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    await flush();
    expect(sessionView(second.getSnapshot()).caption).toBeNull();
    second.stop();
    voices.mockResolvedValue([]);
  });

  it('speaks with the voice kept for the language, while the phone still has it', async () => {
    const daniel = 'com.apple.voice.enhanced.en-GB.Daniel';
    keepCoachVoiceChoice('en', daniel);
    voices.mockResolvedValue([
      { identifier: daniel, name: 'Daniel', language: 'en-GB', quality: 'Enhanced' },
    ]);
    const kept = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    await flush();
    squat();
    expect(speak).toHaveBeenLastCalledWith(
      '1',
      expect.objectContaining({ voice: daniel, language: 'en-GB' }),
    );
    kept.stop();
    voices.mockResolvedValue([
      {
        identifier: 'com.apple.voice.compact.en-US.Samantha',
        name: 'Samantha',
        language: 'en-US',
        quality: 'Default',
      },
    ]);
    const gone = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    await flush();
    squat();
    expect(speak).toHaveBeenLastCalledWith(
      '1',
      expect.objectContaining({ voice: undefined, language: 'en-US' }),
    );
    gone.stop();
    keepCoachVoiceChoice('en', null);
    voices.mockResolvedValue([]);
  });

  it('shows every part out of frame until the first detector frame', () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    const view = () => sessionView(actor.getSnapshot());
    expect(view().missing).toEqual(['head', 'hips', 'feet']);
    hold(100, body({}));
    expect(view().missing).toEqual([]);
    actor.stop();
  });

  it('reports parts out of frame once stable, only while waiting', () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    const view = () => sessionView(actor.getSnapshot());
    const crouched = body({ thigh: 70, shin: 25 });
    hold(500, feetOut(body({})));
    hold(500, crouched);
    hold(500, feetOut(body({})));
    expect(view().missing).toEqual([]);
    hold(600, headOut(body({ thigh: 70, shin: 25 })));
    expect(view().missing).toEqual([]);
    hold(1100, feetOut(body({})));
    const missing = view().missing;
    expect(missing).toEqual(['feet']);
    hold(1000, feetOut(body({})));
    expect(view().missing).toBe(missing);
    expect(spoken()).toEqual(['Your feet are out of frame']);
    play(body({}));
    expect(view()).toMatchObject({ waiting: false, missing: [] });
    expect(spoken()).toEqual(['Your feet are out of frame', 'Go']);
    actor.stop();
  });

  it('keeps the count when the pose is lost mid-set, and carries on without "Go"', () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge: squatTest } }).start();
    const view = () => sessionView(actor.getSnapshot());
    expect(view().started).toBe(false);
    squat();
    hold(2500, feetOut(body({ thigh: 70, shin: 25 })));
    expect(view()).toMatchObject({ waiting: true, started: true, reps: 1, missing: ['feet'] });
    play(body({}));
    squat();
    expect(view()).toMatchObject({ waiting: false, started: true, reps: 2 });
    expect(spoken()).toEqual(['Go', '1', 'Your feet are out of frame', '2']);
    actor.stop();
  });

  it('keeps a burpee set started when the pose is lost after a rep', () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: plan({ exercise: 'burpee', goal: MAX }) },
    }).start();
    const view = () => sessionView(actor.getSnapshot());
    const standing = plank({ standing: true });
    play(standing, plank({}), standing);
    hold(1500, { ...standing, down: undefined });
    play(standing);
    expect(view()).toMatchObject({ waiting: false, started: true, reps: 1 });
    expect(spoken()).toEqual(['Go', '1']);
    actor.stop();
  });

  it('toggles the skeleton and flips the camera only before the first attempt', () => {
    const actor = createActor(workoutSession, { input: { ...LOG, challenge } }).start();
    const view = () => sessionView(actor.getSnapshot());
    expect(view()).toMatchObject({ skeleton: true, camera: 'front' });
    actor.send({ type: 'toggleSkeleton' });
    actor.send({ type: 'flipCamera' });
    expect(view()).toMatchObject({ skeleton: false, camera: 'back' });
    actor.send({ type: 'cameraReady' });
    play(body({}), body({ thigh: 25, shin: 20 }), body({}));
    actor.send({ type: 'flipCamera' });
    expect(view()).toMatchObject({ camera: 'back', started: true });
    actor.send({ type: 'pause' });
    actor.send({ type: 'flipCamera' });
    expect(view()).toMatchObject({ stage: 'paused', camera: 'back' });
    actor.stop();
  });

  it('ignores frames after a flip until the new camera streams, so old frames neither count nor film', async () => {
    const onPose = vi.fn();
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video, onPose },
    }).start();
    const view = () => sessionView(actor.getSnapshot());
    actor.send({ type: 'flipCamera' });
    squat();
    await flush();
    expect(view()).toMatchObject({ reps: 0, waiting: true, started: false, recording: false });
    expect(takes).toHaveLength(0);
    expect(onPose.mock.lastCall?.[1]).toEqual({ angle: null, lowest: null, joints: null });
    actor.send({ type: 'cameraReady' });
    squat();
    await flush();
    expect(view()).toMatchObject({ reps: 1, recording: true });
    actor.stop();
  });

  it('keeps waiting for the new camera when a flip is paused and resumed before it streams', async () => {
    const actor = createActor(workoutSession, {
      input: { ...LOG, challenge: squatTest, video },
    }).start();
    const view = () => sessionView(actor.getSnapshot());
    actor.send({ type: 'flipCamera' });
    actor.send({ type: 'pause' });
    actor.send({ type: 'resume' });
    squat();
    await flush();
    expect(view()).toMatchObject({ reps: 0, recording: false });
    expect(takes).toHaveLength(0);
    actor.send({ type: 'cameraReady' });
    squat();
    await flush();
    expect(view()).toMatchObject({ reps: 1, recording: true });
    actor.stop();
  });
});
