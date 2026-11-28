import { describe, expect, it } from 'vite-plus/test';

import { daysFrom, each, ran, type Logged } from './__fixtures__/ran';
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
    expect(exercise('pushup')).toMatchObject({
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

  it('knows nothing of a challenge left after the day of the review', () => {
    const later = digest(
      ran({
        pushups: {
          plan: [{ steps: [{ exercise: 'pushup', goal: reps(10) }], rounds: 1 }],
          left: { on: '2026-11-24', because: 'too_hard' },
          on: each(daysFrom('2026-11-10', 5), [pushups(reps(10), 10)]),
        },
      }),
      TODAY,
    );
    expect(later.challenges[0]).toMatchObject({ leftOn: null, leftBecause: null });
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

  it('counts the workouts of a challenge without the ones of only empty sets', () => {
    const plan = [{ steps: [{ exercise: 'pushup', goal: reps(10) }], rounds: 1 }];
    const tried = (done: number) => [{ exercise: 'pushup', goal: reps(10), reps: done }];
    const [challenge] = digest(
      ran({
        pushups: {
          plan,
          on: { '2026-11-19': tried(10), '2026-11-20': tried(10), '2026-11-21': tried(0) },
        },
      }),
      TODAY,
    ).challenges;
    expect(challenge).toMatchObject({ trainedDays: 2, workouts: 2 });
  });

  it('tells what each challenge asked at most on the days the person trained it', () => {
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
      Object.fromEntries(
        days.map((day, i) => {
          const lunge = { exercise: 'lunge', goal: reps(10 + i) };
          return [day, [[lunge, lunge]]];
        }),
      ),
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

type Tried = Logged & { noReps?: number };

function trained(days: Record<string, Tried[][]>, versionId: string | null = null): Training {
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
  it('counts a day of only empty sets as not trained, like the streak on the phone', () => {
    const training = trained({
      '2026-11-19': [[pushups(reps(10), 10)]],
      '2026-11-20': [[pushups(reps(10), 0)], [plank(seconds(30), 0)]],
      '2026-11-21': [[pushups(reps(10), 0), plank(seconds(30), 400)]],
    });
    const month = digest(training, TODAY);
    expect(month.trainedOn).toEqual(['2026-11-19', '2026-11-21']);
    expect(month.trainedDays).toBe(2);
  });

  it('draws each day trained in the 30 days: its best set and every goal as reached or short, in order, a test having none', () => {
    const month = digest(
      trained({
        '2026-10-01': [[pushups(reps(10), 6)]],
        '2026-11-21': [[pushups(reps(10), 10)]],
        '2026-11-20': [[pushups(reps(10), 10), pushups(reps(10), 8)], [pushups(MAX, 14)]],
      }),
      TODAY,
    );
    expect(month.trainedOn).toEqual(['2026-11-20', '2026-11-21']);
    expect(month.exercises).toMatchObject([
      {
        best: 14,
        missedGoals: 1,
        days: [
          { day: '2026-11-20', best: 14, reached: [true, false] },
          { day: '2026-11-21', best: 10, reached: [true] },
        ],
      },
    ]);
  });

  it('tells a set that stopped at its goal from one done to the limit, a test or a set that fell short', () => {
    expect(
      only(
        trained({
          '2026-10-10': [[pushups(reps(12), 12)]],
          '2026-11-19': [[pushups(reps(10), 10), pushups(reps(10), 8)]],
          '2026-11-20': [[pushups(reps(9), 9)], [pushups(MAX, 13)]],
        }),
      ),
    ).toMatchObject({
      goalSet: 10,
      limitSet: 13,
      goalSetBefore: 12,
      limitSetBefore: null,
      days: [
        { day: '2026-11-19', goalSet: 10, limitSet: 8 },
        { day: '2026-11-20', goalSet: 9, limitSet: 13 },
      ],
    });
  });

  it('agrees with the month: as many short sets as missed goals, and the best day holds the best set', () => {
    for (const { exercise, days, missedGoals, best } of digest(TWO_MONTHS, TODAY).exercises) {
      expect(
        days.flatMap(({ reached }) => reached).filter((done) => !done),
        exercise,
      ).toHaveLength(missedGoals);
      expect(Math.max(...days.map((day) => day.best)), exercise).toBe(best);
    }
  });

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
      days: [{ day: '2026-11-20', best: 59, reached: [false] }],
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

  it('decides a daily total by the day: 100 reached in three tries is no missed goal, and no try is a limit', () => {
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
    expect(month.exercises).toMatchObject([
      {
        sets: 5,
        total: 170,
        missedGoals: 1,
        goalSet: 50,
        limitSet: null,
        days: [
          { day: '2026-11-20', best: 40, reached: [true] },
          { day: '2026-11-21', best: 50, reached: [false] },
        ],
      },
    ]);
    expect(month.challenges).toMatchObject([{ name: '100 a day', dailyTotal: true }]);
  });
});

describe('what was asked of them', () => {
  const plan = (goal: object, rounds = 1) => [{ steps: [{ exercise: 'pushup', goal }], rounds }];
  const three = (n: number) => [pushups(reps(n), n), pushups(reps(n), n), pushups(reps(n), n)];
  const askedOf = (training: Training) => only(training).asked;

  it('adds up two challenges done on the same days, and not on different days', () => {
    const basics = { plan: plan(reps(10), 3), on: each(daysFrom('2026-11-01', 12), three(10)) };
    const finisher = (on: string[]) => ({
      plan: plan(reps(15)),
      on: each(on, [pushups(reps(15), 15)]),
    });
    expect(askedOf(ran({ basics, finisher: finisher(daysFrom('2026-11-01', 10)) }))).toEqual({
      set: 15,
      day: 45,
    });
    expect(askedOf(ran({ basics, finisher: finisher(daysFrom('2026-11-13', 10)) }))).toEqual({
      set: 15,
      day: 30,
    });
  });

  it('leaves out a one-off done on the same day as the challenge they train', () => {
    const basics = { plan: plan(reps(10), 3), on: each(daysFrom('2026-11-01', 12), three(10)) };
    const party = { plan: plan(reps(50)), on: { '2026-11-05': [pushups(reps(50), 50)] } };
    expect(askedOf(ran({ basics, party }))).toEqual({ set: 10, day: 30 });
  });

  it('measures a growing challenge on the days they trained, not its first days', () => {
    const month = digest(
      ran({
        growing: {
          plan: plan({ type: 'reps', n: 10, last: 30 }),
          on: {
            '2026-10-25': [pushups(reps(10), 10)],
            '2026-10-26': [pushups(reps(11), 11)],
            '2026-11-23': [pushups(reps(30), 30)],
          },
        },
      }),
      TODAY,
    );
    expect(month.challenges[0].asked).toEqual({ pushup: { set: 30, day: 30 } });
    expect(month.exercises[0].asked).toEqual({ set: 30, day: 30 });
  });

  it('takes a daily total as what one day asked, not one set', () => {
    const month = digest(
      ran({
        daily: {
          plan: plan(reps(100)),
          dailyTotal: true,
          on: each(daysFrom('2026-11-10', 5), [pushups(reps(100), 60), pushups(reps(100), 40)]),
        },
      }),
      TODAY,
    );
    expect(month.challenges[0].asked).toEqual({ pushup: { set: null, day: 100 } });
    expect(month.exercises[0].asked).toEqual({ set: null, day: 100 });
  });

  const againOn = (training: Training, day: string, times: number): Training => {
    const copies = training.workouts
      .filter((workout) => workout.day === day)
      .flatMap((workout) =>
        Array.from({ length: times - 1 }, (_, i) => ({ ...workout, id: `${workout.id}+${i}` })),
      );
    const setsOf = (id: string) =>
      training.sets.filter(({ workoutId }) => workoutId === id.split('+')[0]);
    return {
      ...training,
      workouts: [...training.workouts, ...copies],
      sets: [
        ...training.sets,
        ...copies.flatMap(({ id }) => setsOf(id).map((set) => ({ ...set, workoutId: id }))),
      ],
    };
  };

  it('counts a workout tried three times on one day once', () => {
    const basics = { plan: plan(reps(20), 3), on: each(daysFrom('2026-11-01', 5), three(20)) };
    expect(askedOf(againOn(ran({ basics }), '2026-11-03', 3))).toEqual({ set: 20, day: 60 });
  });

  it('keeps a one-day quota tried three times on that day a one-off', () => {
    const basics = { plan: plan(reps(10), 3), on: each(daysFrom('2026-11-01', 12), three(10)) };
    const party = {
      plan: plan(reps(100)),
      dailyTotal: true,
      on: { '2026-11-05': [pushups(reps(100), 40)] },
    };
    expect(askedOf(againOn(ran({ basics, party }), '2026-11-05', 3))).toEqual({
      set: 10,
      day: 30,
    });
  });

  it('has nothing asked when they only tested', () => {
    expect(
      askedOf(
        ran({
          tests: { plan: plan(MAX), on: each(daysFrom('2026-11-01', 3, 7), [pushups(MAX, 20)]) },
        }),
      ),
    ).toBeNull();
  });

  describe('a run that ended without you quitting', () => {
    const plan = [{ steps: [{ exercise: 'lunge', goal: reps(20) }], rounds: 3 }];
    const lunges = (n: number) => [{ exercise: 'lunge', goal: reps(20), reps: n }];
    const ended = (on: string) => ({ endedOn: on, endReason: 'left' as const });
    const month = (runs: Record<string, { on: string[]; ended?: string; because?: 'hurt' }>) => {
      const training = ran(
        Object.fromEntries(
          Object.entries(runs).map(([id, { on }]) => [id, { plan, on: each(on, lunges(20)) }]),
        ),
      );
      const shaped = training.runs.map((run, i) => {
        const { ended: on, because } = Object.values(runs)[i];
        return {
          ...run,
          currentVersionId: 'lunges',
          ...(on && ended(on)),
          leaveReason: because ?? null,
        };
      });
      return digest(
        {
          ...training,
          runs: shaped,
          workouts: training.workouts.map((workout) => ({ ...workout, versionId: 'lunges' })),
          versions: [{ id: 'lunges', name: 'Lunges', days: 30, dailyTotal: false, plan }],
        },
        TODAY,
      ).challenges.map(({ startedOn, workouts, leftOn }) => ({ startedOn, workouts, leftOn }));
    };

    it('leaves out a run an arena replaced before you trained it', () => {
      expect(
        month({
          solo: { on: [], ended: '2026-11-15' },
          arena: { on: daysFrom('2026-11-16', 7) },
        }),
      ).toEqual([{ startedOn: '2026-11-16', workouts: 7, leftOn: null }]);
    });

    it('counts no quit for a trained run an arena or the next cycle took over', () => {
      expect(
        month({
          cycle1: { on: daysFrom('2026-11-02', 7), ended: '2026-11-09' },
          cycle2: { on: daysFrom('2026-11-09', 7) },
        }),
      ).toEqual([
        { startedOn: '2026-11-02', workouts: 7, leftOn: null },
        { startedOn: '2026-11-09', workouts: 7, leftOn: null },
      ]);
    });

    it('counts no quit for a run trained on the day an arena took it over', () => {
      expect(
        month({
          solo: { on: ['2026-11-16'], ended: '2026-11-16' },
          arena: { on: daysFrom('2026-11-16', 5) },
        }).map(({ leftOn }) => leftOn),
      ).toEqual([null, null]);
    });

    it('leaves out an arena called off before it began', () => {
      expect(month({ arena: { on: [], ended: '2026-11-20' } })).toEqual([]);
    });

    it('counts a quit you gave no reason for and never came back from', () => {
      expect(month({ solo: { on: daysFrom('2026-11-02', 3), ended: '2026-11-05' } })).toEqual([
        { startedOn: '2026-11-02', workouts: 3, leftOn: '2026-11-05' },
      ]);
    });

    it('counts a quit you gave a reason for even when you came back', () => {
      expect(
        month({
          first: { on: daysFrom('2026-11-02', 3), ended: '2026-11-05', because: 'hurt' },
          again: { on: daysFrom('2026-11-12', 3) },
        }),
      ).toEqual([
        { startedOn: '2026-11-02', workouts: 3, leftOn: '2026-11-05' },
        { startedOn: '2026-11-12', workouts: 3, leftOn: null },
      ]);
    });
  });
});
