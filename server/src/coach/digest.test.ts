import { describe, expect, it } from 'vite-plus/test';

import { TODAY, TWO_MONTHS } from './__fixtures__/two-months';
import { digest, type Training } from './digest';

describe('digest', () => {
  const month = digest(TWO_MONTHS, TODAY);
  const exercise = (id: string) => month.exercises.find((e) => e.exercise === id);

  it('covers the last 30 days and counts the days trained in them and in the 30 before', () => {
    expect(month).toMatchObject({
      from: '2026-10-25',
      to: '2026-11-23',
      trainedDays: 21,
      trainedDaysBefore: 21,
    });
    expect(Object.entries(month.trainedByWeekday)).toEqual([
      ['MON', 5],
      ['TUE', 4],
      ['WED', 4],
      ['THU', 4],
      ['FRI', 4],
      ['SAT', 0],
      ['SUN', 0],
    ]);
  });

  it('shows strength through max tests and effort through how much the last reps slow down', () => {
    expect(exercise('pushup')).toEqual({
      exercise: 'pushup',
      unit: 'reps',
      sets: 64,
      total: 775,
      totalBefore: 518,
      best: 19,
      bestBefore: 14,
      tests: [
        { day: '2026-10-20', amount: 14 },
        { day: '2026-11-20', amount: 19 },
      ],
      missedGoals: 0,
      failedReps: 0,
      lastRepsSlower: 1.4,
    });
    expect(exercise('squat')).toMatchObject({ total: 1575, totalBefore: 1575, lastRepsSlower: 1 });
  });

  it('measures holds in seconds', () => {
    expect(exercise('plank')).toMatchObject({
      unit: 'seconds',
      total: 1030,
      totalBefore: 1005,
      best: 85,
      bestBefore: 60,
      lastRepsSlower: null,
    });
  });

  it('counts sets that stopped short of their goal and the reps that failed', () => {
    expect(exercise('lunge')).toMatchObject({
      sets: 12,
      total: 112,
      totalBefore: 0,
      bestBefore: null,
      missedGoals: 8,
      failedReps: 20,
      lastRepsSlower: 1.8,
    });
  });

  it('lists the challenges of the month with how far each got, how it felt, and why it was left', () => {
    expect(month.challenges).toMatchObject([
      {
        name: 'Basics, more push-ups',
        days: 30,
        startedOn: '2026-10-25',
        trainedDays: 21,
        workouts: 21,
        felt: { easy: 5, okay: 12, hard: 0 },
        leftOn: null,
        leftBecause: null,
      },
      {
        name: 'Max test',
        days: 1,
        startedOn: '2026-11-20',
        trainedDays: 1,
        workouts: 1,
        felt: { easy: 0, okay: 0, hard: 1 },
        leftOn: null,
      },
      {
        name: 'Leg week',
        days: 7,
        startedOn: '2026-11-10',
        trainedDays: 4,
        workouts: 4,
        felt: { easy: 0, okay: 1, hard: 3 },
        leftOn: '2026-11-13',
        leftBecause: 'too_hard',
      },
    ]);
  });

  it('keeps a challenge started or left in the 30 days with no workout in it', () => {
    const plan = [{ steps: [{ exercise: 'lunge', goal: { type: 'reps', n: 20 } }], rounds: 3 }];
    const run = { endedOn: null, endReason: null, leaveReason: null, pinnedVersionId: null };
    const month = digest(
      {
        ...TWO_MONTHS,
        runs: [
          ...TWO_MONTHS.runs,
          {
            ...run,
            id: 'left-at-once',
            startedOn: '2026-10-01',
            endedOn: '2026-11-02',
            endReason: 'left',
            leaveReason: 'too_hard',
            currentVersionId: 'lunges-v2',
          },
          { ...run, id: 'just-joined', startedOn: '2026-11-22', currentVersionId: 'lunges-v2' },
          { ...run, id: 'long-ago', startedOn: '2026-10-01', currentVersionId: 'lunges-v2' },
        ],
        versions: [
          ...TWO_MONTHS.versions,
          { id: 'lunges-v2', name: 'Lunges', days: 14, dailyTotal: false, plan },
        ],
      },
      TODAY,
    );
    expect(month.challenges.filter(({ name }) => name === 'Lunges')).toEqual([
      {
        name: 'Lunges',
        days: 14,
        dailyTotal: false,
        startedOn: '2026-10-01',
        trainedDays: 0,
        workouts: 0,
        felt: { easy: 0, okay: 0, hard: 0 },
        leftOn: '2026-11-02',
        leftBecause: 'too_hard',
        plan,
        asked: { lunge: { set: 20, day: 60 } },
      },
      {
        name: 'Lunges',
        days: 14,
        dailyTotal: false,
        startedOn: '2026-11-22',
        trainedDays: 0,
        workouts: 0,
        felt: { easy: 0, okay: 0, hard: 0 },
        leftOn: null,
        leftBecause: null,
        plan,
        asked: { lunge: { set: 20, day: 60 } },
      },
    ]);
  });

  it('tells what each challenge asked at most, up to the day the person got to', () => {
    expect(month.challenges.map(({ name, asked }) => ({ name, asked }))).toEqual([
      {
        name: 'Basics, more push-ups',
        asked: {
          squat: { set: 25, day: 75 },
          pushup: { set: 12, day: 36 },
          plank: { set: 45, day: 45 },
        },
      },
      { name: 'Max test', asked: {} },
      { name: 'Leg week', asked: { lunge: { set: 12, day: 36 } } },
    ]);
    const days = [
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
    ];
    const growing = trained(
      Object.fromEntries(days.map((day) => [day, [[{ exercise: 'lunge', goal: reps(15) }]]])),
      'growing',
    );
    const [lunges] = digest(
      {
        ...growing,
        runs: [
          {
            id: 'run',
            startedOn: '2026-11-16',
            endedOn: null,
            endReason: null,
            leaveReason: null,
            pinnedVersionId: null,
            currentVersionId: 'growing',
          },
        ],
        versions: [
          {
            id: 'growing',
            name: 'Lunges up',
            days: 11,
            dailyTotal: false,
            plan: [
              {
                steps: [{ exercise: 'lunge', goal: { type: 'reps', n: 10, last: 20 } }],
                rounds: 2,
              },
            ],
          },
        ],
      },
      TODAY,
    ).challenges;
    expect(lunges.asked).toEqual({ lunge: { set: 15, day: 30 } });
  });

  it('counts only the workouts and efforts inside the 30 days', () => {
    const earlier = digest(TWO_MONTHS, '2026-11-12');
    expect(earlier.challenges.find(({ startedOn }) => startedOn === '2026-10-25')).toMatchObject({
      workouts: 14,
      felt: { easy: 3, okay: 9, hard: 0 },
    });
  });
});

const MAX = { type: 'max' };
const reps = (n: number) => ({ type: 'reps', n });
const seconds = (n: number) => ({ type: 'seconds', n });

type Logged = { exercise: string; goal: object; reps?: number; heldMs?: number; noReps?: number };

function trained(days: Record<string, Logged[][]>, versionId: string | null = null): Training {
  const workouts = Object.entries(days).flatMap(([day, tries]) =>
    tries.map((_, i) => ({ id: `${day}-${i}`, runId: 'run', versionId, day, effort: null })),
  );
  const sets = Object.entries(days).flatMap(([day, tries]) =>
    tries.flatMap((logged, i) =>
      logged.map(({ exercise, goal, reps = 0, heldMs = 0, noReps = 0 }) => ({
        workoutId: `${day}-${i}`,
        exercise,
        goal,
        reps,
        noReps,
        heldMs,
        attempts: [],
      })),
    ),
  );
  return { runs: [], versions: [], workouts, sets };
}

const pushups = (goal: object, done: number, noReps = 0) => ({
  exercise: 'pushup',
  goal,
  reps: done,
  noReps,
});
const plank = (goal: object, heldMs: number) => ({ exercise: 'plank', goal, heldMs });
const only = (training: Training) => {
  const [exercise] = digest(training, TODAY).exercises;
  return exercise;
};

describe('digest of the sets', () => {
  it('keeps one test a day, the best of its rounds', () => {
    expect(
      only(
        trained({
          '2026-11-10': [[pushups(MAX, 14)]],
          '2026-11-20': [[pushups(MAX, 19), pushups(MAX, 15), pushups(MAX, 12)]],
        }),
      ),
    ).toMatchObject({
      sets: 4,
      tests: [
        { day: '2026-11-10', amount: 14 },
        { day: '2026-11-20', amount: 19 },
      ],
    });
  });

  it('counts a hold the way the app does: 59.6 seconds of 60 is 59 and a missed goal', () => {
    expect(only(trained({ '2026-11-20': [[plank(seconds(60), 59_600)]] }))).toMatchObject({
      unit: 'seconds',
      total: 59,
      best: 59,
      missedGoals: 1,
    });
  });

  it('keeps a set with no counted rep: a test of 0 and its failed reps', () => {
    expect(
      only(
        trained({
          '2026-11-10': [[pushups(MAX, 8)]],
          '2026-11-20': [[pushups(MAX, 0, 4)], [pushups(reps(10), 0, 2)]],
        }),
      ),
    ).toMatchObject({
      sets: 3,
      tests: [
        { day: '2026-11-10', amount: 8 },
        { day: '2026-11-20', amount: 0 },
      ],
      missedGoals: 1,
      failedReps: 6,
    });
  });

  it('decides a daily total by the day: 100 reached in three tries is no missed goal', () => {
    const hundred = reps(100);
    const training = trained(
      {
        '2026-11-20': [[pushups(hundred, 40)], [pushups(hundred, 30)], [pushups(hundred, 30)]],
        '2026-11-21': [[pushups(hundred, 50)], [pushups(hundred, 20)]],
      },
      'daily',
    );
    const month = digest(
      {
        ...training,
        runs: [
          {
            id: 'run',
            startedOn: '2026-11-20',
            endedOn: null,
            endReason: null,
            leaveReason: null,
            pinnedVersionId: null,
            currentVersionId: 'daily',
          },
        ],
        versions: [
          {
            id: 'daily',
            name: '100 a day',
            days: 30,
            dailyTotal: true,
            plan: [{ steps: [{ exercise: 'pushup', goal: hundred }], rounds: 1 }],
          },
        ],
      },
      TODAY,
    );
    expect(month.exercises).toMatchObject([{ sets: 5, total: 170, missedGoals: 2 }]);
    expect(month.challenges).toMatchObject([{ name: '100 a day', dailyTotal: true }]);
  });
});
