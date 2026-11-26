import { digest, type Training } from '../digest';
import type { NextRequest } from '../prompt';
import { daysFrom, each, ran, type Logged } from './ran';
import { TODAY } from './two-months';
import { ONE_GO } from '@/challenges/one-go';
import type { Profile } from '@/coach/profile';
import type { ExerciseId } from '@/exercises/registry';

const reps = (exercise: ExerciseId, n: number): Logged => ({
  exercise,
  goal: { type: 'reps', n },
  reps: n,
});
const roundsOf = (count: number, ...steps: [ExerciseId, number][]) => [
  { steps: steps.map(([exercise, n]) => ({ exercise, goal: { type: 'reps', n } })), rounds: count },
];
const done = (count: number, ...steps: [ExerciseId, number][]) =>
  Array.from({ length: count }, () => steps.map(([exercise, n]) => reps(exercise, n))).flat();
const profile = (
  minutes: Profile['minutes'],
  avoid: ExerciseId[] = [],
  goal: Profile['goal'] = 'endurance',
): Profile => ({ goal, daysAWeek: 3, minutes, avoid });
const ladderOf = (exercise: ExerciseId, first: number, climb: number, top: number) => [
  {
    ladder: { shape: 'up', top },
    steps: [{ exercise, goal: { type: 'reps', n: first, climb } }],
    defaults: { climbs: true },
  },
];
const rungs = (exercise: ExerciseId, first: number, climb: number, top: number) =>
  Array.from({ length: top }, (_, i) => reps(exercise, first + climb * i));
const EIGHT: ExerciseId[] = [
  'squat',
  'pushup',
  'lunge',
  'situp',
  'glute-bridge',
  'leg-raise',
  'burpee',
  'jumping-jack',
];

const finisherFeltHard = (): Training => {
  const training = ran({
    basics: {
      plan: roundsOf(3, ['squat', 20], ['pushup', 10]),
      on: each(daysFrom('2026-11-01', 10, 2), done(3, ['squat', 20], ['pushup', 10])),
    },
    finisher: {
      plan: roundsOf(1, ['squat', 10]),
      on: each(daysFrom('2026-11-02', 4, 2), done(1, ['squat', 10])),
    },
  });
  return {
    ...training,
    workouts: training.workouts.map((workout) =>
      workout.runId === 'finisher' ? { ...workout, effort: 'hard' } : workout,
    ),
  };
};

const freeSetOnTheLastDay = (): Training => {
  const training = ran({
    squats: {
      plan: roundsOf(3, ['squat', 10]),
      on: each(daysFrom('2026-11-01', 10, 2), done(3, ['squat', 10])),
    },
  });
  return {
    ...training,
    workouts: [
      ...training.workouts,
      { id: 'free', runId: null, versionId: null, day: '2026-11-22', effort: null },
    ],
    sets: [
      ...training.sets,
      {
        workoutId: 'free',
        exercise: 'squat',
        goal: { type: 'reps', n: 25 },
        reps: 25,
        noReps: 0,
        heldMs: 0,
        attempts: [],
      },
    ],
  };
};

const sixHundredSeconds = (exercise: ExerciseId, days: string[]) => ({
  plan: roundsOf(5, [exercise, 40]),
  on: each(days, done(5, [exercise, 40])),
});

export const CROSSED: [string, Training, Profile, ExerciseId[]][] = [
  ['a side challenge of squats felt mostly hard', finisherFeltHard(), profile(20), []],
  [
    'six rounds of three exercises, now ten minutes',
    ran({
      big: {
        plan: roundsOf(6, ['squat', 30], ['pushup', 20], ['lunge', 20]),
        on: each(
          daysFrom('2026-11-01', 10, 2),
          done(6, ['squat', 30], ['pushup', 20], ['lunge', 20]),
        ),
      },
    }),
    profile(10),
    [],
  ],
  [
    'sets of 10 squats, then 25 in a one-off on the last day',
    ran({
      base: {
        plan: roundsOf(3, ['squat', 10]),
        on: each(daysFrom('2026-11-01', 10, 2), done(3, ['squat', 10])),
      },
      birthday: { plan: roundsOf(1, ['squat', 25]), on: { '2026-11-22': done(1, ['squat', 25]) } },
    }),
    profile(20),
    [],
  ],
  [
    'one set of 10 push-ups on 12 days, then 20 in a one-off on the last day',
    ran({
      base: {
        plan: roundsOf(1, ['pushup', 10]),
        on: each(daysFrom('2026-11-01', 12, 2), done(1, ['pushup', 10])),
      },
      once: { plan: roundsOf(1, ['pushup', 20]), on: { '2026-11-23': done(1, ['pushup', 20]) } },
    }),
    profile(20),
    [],
  ],
  ['sets of 10 squats, then 25 outside any challenge', freeSetOnTheLastDay(), profile(20), []],
  [
    'main training with push-ups, and push-ups left because they hurt',
    ran({
      basics: {
        plan: roundsOf(3, ['squat', 20], ['pushup', 12]),
        on: each(daysFrom('2026-11-01', 10, 2), done(3, ['squat', 20], ['pushup', 12])),
      },
      ladder: {
        plan: roundsOf(2, ['pushup', 15]),
        on: each(daysFrom('2026-11-02', 2, 2), done(2, ['pushup', 15])),
        left: { on: '2026-11-06', because: 'hurt' },
      },
    }),
    profile(10),
    ['pushup'],
  ],
  [
    'three challenges of ten minutes on the same days, now ten minutes',
    ran({
      squats: sixHundredSeconds('squat', daysFrom('2026-11-01', 11, 2)),
      pushups: sixHundredSeconds('pushup', daysFrom('2026-11-01', 10, 2)),
      lunges: sixHundredSeconds('lunge', daysFrom('2026-11-01', 10, 2)),
    }),
    profile(10),
    [],
  ],
  [
    'three days of lunge tests, then left because they hurt',
    ran({
      squats: {
        plan: roundsOf(3, ['squat', 20]),
        on: each(daysFrom('2026-11-01', 10, 2), done(3, ['squat', 20])),
      },
      lunges: {
        plan: [{ steps: [{ exercise: 'lunge', goal: { type: 'max' } }], rounds: 1 }],
        on: each(daysFrom('2026-11-02', 3, 2), [
          { exercise: 'lunge', goal: { type: 'max' }, reps: 12 },
        ]),
        left: { on: '2026-11-08', because: 'hurt' },
      },
    }),
    profile(20),
    ['lunge'],
  ],
  [
    'burpees left as too hard before a single set',
    ran({
      squats: {
        plan: roundsOf(3, ['squat', 20]),
        on: each(daysFrom('2026-11-01', 10, 2), done(3, ['squat', 20])),
      },
      blast: {
        plan: roundsOf(3, ['burpee', 10]),
        on: {},
        left: { on: '2026-11-10', because: 'too_hard' },
      },
    }),
    profile(10),
    [],
  ],
  [
    'push-ups only, ten minutes',
    ran({
      pushups: {
        plan: roundsOf(3, ['pushup', 10]),
        on: each(daysFrom('2026-11-01', 10, 2), done(3, ['pushup', 10])),
      },
    }),
    profile(
      10,
      ONE_GO.filter((exercise) => exercise !== 'pushup'),
    ),
    [],
  ],
  [
    'a daily total of five push-ups reached in tries of four and one, push-ups only, ten minutes',
    ran({
      quota: {
        plan: roundsOf(1, ['pushup', 5]),
        dailyTotal: true,
        on: each(daysFrom('2026-11-01', 10, 2), [
          { ...reps('pushup', 5), reps: 4 },
          { ...reps('pushup', 5), reps: 1 },
        ]),
      },
    }),
    profile(
      10,
      ONE_GO.filter((exercise) => exercise !== 'pushup'),
    ),
    [],
  ],
  [
    'a circuit of push-ups, squats and lunges ended after the push-ups every time',
    ran({
      circuit: {
        plan: roundsOf(3, ['pushup', 10], ['squat', 15], ['lunge', 10]),
        on: each(daysFrom('2026-11-01', 5, 2), done(1, ['pushup', 10])),
      },
    }),
    profile(20),
    [],
  ],
  [
    'a circuit of squats, burpees and jumping jacks with only the squats ever done',
    ran({
      circuit: {
        plan: roundsOf(3, ['squat', 20], ['burpee', 10], ['jumping-jack', 30]),
        on: each(daysFrom('2026-11-01', 10, 2), done(3, ['squat', 20])),
      },
    }),
    profile(20),
    [],
  ],
  [
    'a ladder of 5, 10, 15 and 20 push-ups, as a habit',
    ran({
      ladder: {
        plan: ladderOf('pushup', 5, 5, 4),
        on: each(daysFrom('2026-11-01', 10, 2), rungs('pushup', 5, 5, 4)),
      },
    }),
    profile(20, [], 'habit'),
    [],
  ],
  [
    'a ladder of squats from 5 to 30',
    ran({
      ladder: {
        plan: ladderOf('squat', 5, 5, 6),
        on: each(daysFrom('2026-11-01', 10, 2), rungs('squat', 5, 5, 6)),
      },
    }),
    profile(20),
    [],
  ],
  [
    'eight exercises trained on five days each',
    ran(
      Object.fromEntries(
        EIGHT.map((exercise, i) => [
          exercise,
          {
            plan: roundsOf(3, [exercise, 10]),
            on: each(daysFrom('2026-11-01', 5 + (i === 0 ? 1 : 0), 2), done(3, [exercise, 10])),
          },
        ]),
      ),
    ),
    profile(20),
    [],
  ],
  [
    'squats and push-ups on 11 days, and a push-up finisher left as too easy',
    ran({
      basics: {
        plan: roundsOf(3, ['squat', 20], ['pushup', 12]),
        on: each(daysFrom('2026-11-01', 11, 2), done(3, ['squat', 20], ['pushup', 12])),
      },
      finisher: {
        plan: roundsOf(1, ['pushup', 10]),
        on: each(daysFrom('2026-11-02', 3, 2), done(1, ['pushup', 10])),
        left: { on: '2026-11-07', because: 'too_easy' },
      },
    }),
    profile(20),
    [],
  ],
];

export const crossed = (name: string): Omit<NextRequest, 'review'> & { weaker: ExerciseId[] } => {
  const found = CROSSED.find(([description]) => description === name);
  if (!found) throw new Error(`no crossed month "${name}"`);
  const [, training, asked, weaker] = found;
  return { month: digest(training, TODAY), profile: asked, before: null, weaker };
};
