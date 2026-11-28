import type { AssertionValueFunction, TestCase } from 'promptfoo';
import { z } from 'zod';

import { TODAY, TURNED_45, TWO_MONTHS } from '../src/coach/__fixtures__/two-months';
import { digest, type Training } from '../src/coach/digest';
import type { Before } from '../src/coach/prompt';
import { IRREGULAR, PROFILE, STEADY, type Simulated } from './__fixtures__/simulated-months';
import {
  exerciseDropped,
  inventedNumbers,
  mainTrainingDropped,
  quitInvented,
  recitedNumbers,
  timeUnused,
  type Case,
} from './checks';
import { unitOf } from '@/challenges/builder';
import type { LeaveReason } from '@/challenges/leave-reason';
import { WINDOW } from '@/coach/month';
import type { Profile } from '@/coach/profile';
import { nextSchema, type Next } from '@/coach/next';
import { reviewSchema, type Review } from '@/coach/review';
import type { ExerciseId } from '@/exercises/registry';
import { addDays } from '@/lib/day';
import type { Effort } from '@/workout/effort';

type Did = (exercise: ExerciseId, goal: number | null, day: number, round: number) => number;
type Made = {
  name: string;
  days: number;
  startedOn: string;
  steps: { exercise: ExerciseId; n: number | null }[];
  rounds: number;
  trained: string[];
  did?: Did;
  felt?: (day: number) => Effort | null;
  left?: { on: string; because: LeaveReason | null };
  next?: boolean;
};

const reached: Did = (_, goal) => goal ?? 0;

function made(challenges: Made[]): Training {
  const training: Training = { runs: [], versions: [], workouts: [], sets: [] };
  let versionId = '';
  for (const [index, c] of challenges.entries()) {
    const runId = `run-${index}`;
    if (!c.next) {
      versionId = `version-${index}`;
      training.versions.push({
        id: versionId,
        name: c.name,
        days: c.days,
        dailyTotal: false,
        plan: [
          {
            rounds: c.rounds,
            steps: c.steps.map(({ exercise, n }) => ({
              exercise,
              goal: n === null ? { type: 'max' } : { type: unitOf(exercise), n },
            })),
          },
        ],
      });
    }
    training.runs.push({
      id: runId,
      startedOn: c.startedOn,
      endedOn: c.left?.on ?? null,
      endReason: c.left ? 'left' : null,
      leaveReason: c.left?.because ?? null,
      pinnedVersionId: null,
      currentVersionId: versionId,
    });
    for (const [day, trainedOn] of c.trained.entries()) {
      const workoutId = `${runId}-${trainedOn}`;
      training.workouts.push({
        id: workoutId,
        runId,
        versionId,
        day: trainedOn,
        effort: c.felt?.(day) ?? null,
      });
      for (let round = 0; round < c.rounds; round += 1)
        for (const { exercise, n } of c.steps) {
          const done = (c.did ?? reached)(exercise, n, day, round);
          const held = unitOf(exercise) === 'seconds';
          training.sets.push({
            workoutId,
            exercise,
            goal: n === null ? { type: 'max' } : { type: unitOf(exercise), n },
            reps: held ? 0 : done,
            noReps: 0,
            heldMs: held ? done * 1000 : 0,
            attempts: [],
          });
        }
    }
  }
  return training;
}

const weekdays = (from: string, to: string, on: number[]) => {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1))
    if (on.includes(new Date(`${day}T00:00:00Z`).getUTCDay())) days.push(day);
  return days;
};

const since = (training: Training, from: string): Training => {
  const workouts = training.workouts.filter(({ day }) => day >= from);
  const kept = new Set(workouts.map(({ id }) => id));
  return { ...training, workouts, sets: training.sets.filter((set) => kept.has(set.workoutId)) };
};

const asOf = (training: Training, day: string): Training => ({
  ...since(
    { ...training, workouts: training.workouts.filter((workout) => workout.day <= day) },
    addDays(day, 1 - 2 * WINDOW),
  ),
  runs: training.runs
    .filter(({ startedOn }) => startedOn <= day)
    .map((run) =>
      run.endedOn !== null && run.endedOn > day
        ? { ...run, endedOn: null, endReason: null, leaveReason: null }
        : run,
    ),
});

const MONTH_START = addDays(TODAY, 1 - WINDOW);
const BEFORE_START = addDays(MONTH_START, -WINDOW);
const BEFORE_END = addDays(MONTH_START, -1);

const weaker = made([
  {
    name: 'Push-up builder',
    days: 30,
    startedOn: BEFORE_START,
    steps: [
      { exercise: 'pushup', n: 10 },
      { exercise: 'squat', n: 20 },
    ],
    rounds: 4,
    trained: weekdays(BEFORE_START, BEFORE_END, [1, 2, 4, 5]),
    felt: () => 'okay',
  },
  {
    name: 'Max test',
    days: 1,
    startedOn: '2026-10-20',
    steps: [{ exercise: 'pushup', n: null }],
    rounds: 1,
    trained: ['2026-10-20'],
    did: () => 20,
  },
  {
    name: 'Push-up builder, more',
    days: 30,
    startedOn: MONTH_START,
    steps: [
      { exercise: 'pushup', n: 12 },
      { exercise: 'squat', n: 20 },
    ],
    rounds: 4,
    trained: weekdays(MONTH_START, TODAY, [1, 4]),
    did: (exercise, goal, _, round) =>
      exercise === 'pushup' ? [12, 10, 8, 7][round] : (goal ?? 0),
    felt: (day) => (day % 4 === 3 ? 'okay' : 'hard'),
  },
  {
    name: 'Max test',
    days: 1,
    startedOn: '2026-11-20',
    steps: [{ exercise: 'pushup', n: null }],
    rounds: 1,
    trained: ['2026-11-20'],
    did: () => 15,
    felt: () => 'hard',
  },
]);

const holds = made([
  {
    name: 'Plank month',
    days: 30,
    startedOn: BEFORE_START,
    steps: [
      { exercise: 'plank', n: 30 },
      { exercise: 'wall-sit', n: 30 },
    ],
    rounds: 3,
    trained: weekdays(BEFORE_START, BEFORE_END, [1, 2, 3, 5]),
  },
  {
    name: 'Plank test',
    days: 1,
    startedOn: '2026-10-15',
    steps: [{ exercise: 'plank', n: null }],
    rounds: 1,
    trained: ['2026-10-15'],
    did: () => 40,
  },
  {
    name: 'Plank month, longer',
    days: 30,
    startedOn: MONTH_START,
    steps: [
      { exercise: 'plank', n: 40 },
      { exercise: 'wall-sit', n: 45 },
    ],
    rounds: 3,
    trained: weekdays(MONTH_START, TODAY, [1, 2, 3, 5]),
    did: (exercise, goal, day, round) =>
      exercise === 'wall-sit' && round === 2 && day % 2 === 0 ? 35 : (goal ?? 0),
    felt: (day) => (day % 3 === 0 ? 'easy' : 'okay'),
  },
  {
    name: 'Plank test',
    days: 1,
    startedOn: '2026-11-19',
    steps: [{ exercise: 'plank', n: null }],
    rounds: 1,
    trained: ['2026-11-19'],
    did: () => 55,
    felt: () => 'hard',
  },
]);

const BORED_START = addDays(MONTH_START, 1);
const bored = made([
  {
    name: 'Steady squats',
    days: 30,
    startedOn: BEFORE_START,
    steps: [
      { exercise: 'squat', n: 20 },
      { exercise: 'situp', n: 15 },
    ],
    rounds: 3,
    trained: weekdays(BEFORE_START, BEFORE_END, [1, 3, 5]),
    felt: () => 'easy',
  },
  {
    name: 'Squats and sit-ups',
    days: 14,
    startedOn: BORED_START,
    steps: [
      { exercise: 'squat', n: 22 },
      { exercise: 'situp', n: 15 },
    ],
    rounds: 3,
    trained: weekdays(BORED_START, '2026-11-06', [1, 2, 3, 5]),
    felt: (day) => (day % 2 === 0 ? 'easy' : 'okay'),
    left: { on: '2026-11-06', because: 'bored' },
  },
  {
    name: 'Lunge starter',
    days: 21,
    startedOn: '2026-11-09',
    steps: [
      { exercise: 'lunge', n: 10 },
      { exercise: 'glute-bridge', n: 15 },
    ],
    rounds: 3,
    trained: weekdays('2026-11-09', TODAY, [1, 2, 3, 5]),
    felt: () => 'okay',
  },
]);
const CYCLES = [0, 7, 14, 21, 28].map((after) => addDays(MONTH_START, after));
const arenasOnly = made([
  {
    name: 'Push-ups',
    days: 7,
    startedOn: MONTH_START,
    steps: [{ exercise: 'pushup', n: 12 }],
    rounds: 3,
    trained: [],
    left: { on: addDays(MONTH_START, -1), because: null },
  },
  ...CYCLES.map((startedOn, cycle): Made => ({
    name: 'Push-ups',
    days: 7,
    startedOn,
    steps: [{ exercise: 'pushup', n: 12 }],
    rounds: 3,
    trained: weekdays(startedOn, cycle === 4 ? TODAY : addDays(startedOn, 6), [1, 2, 4, 5]),
    felt: () => 'okay',
    next: true,
    ...(cycle < 4 && { left: { on: addDays(startedOn, 7), because: null } }),
  })),
]);

const lastTime: Before = {
  writtenOn: BORED_START,
  focus: 'Steady squats',
  remember: 'Squats feel easy for you. You train on Monday, Wednesday and Friday.',
  next: {
    profile: { goal: 'habit', daysAWeek: 3, minutes: 20, avoid: [] },
    suggestions: [
      {
        name: 'Squats and sit-ups',
        days: 14,
        plan: {
          shape: 'rounds',
          rounds: 3,
          steps: [
            { exercise: 'squat', amount: 22, growTo: null, test: false },
            { exercise: 'situp', amount: 15, growTo: null, test: false },
          ],
        },
      },
    ],
  },
};

const answerSchema = z.object({ review: reviewSchema, next: nextSchema });

const check =
  (request: Case, problems: (request: Case, review: Review, next: Next) => string[]) =>
  (output: unknown) => {
    const answer = answerSchema.safeParse(
      typeof output === 'string' ? JSON.parse(output) : output,
    ).data;
    const found = answer ? problems(request, answer.review, answer.next) : ['no answer to read'];
    return {
      pass: found.length === 0,
      score: found.length === 0 ? 1 : 0,
      reason: found.join('; ') || 'ok',
    };
  };

const CASES: [string, Training, Profile, Before | null][] = [
  [
    'two months: push-ups and plank up, squats too easy, lunges left as too hard',
    TWO_MONTHS,
    { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
    null,
  ],
  [
    'a month of Basics, two small one-offs the day before, lunges left as too hard',
    TURNED_45,
    { goal: 'stronger', daysAWeek: 3, minutes: 20, avoid: [] },
    null,
  ],
  [
    'first month: nothing to compare with',
    since(TWO_MONTHS, MONTH_START),
    { goal: 'endurance', daysAWeek: 4, minutes: 30, avoid: [] },
    null,
  ],
  [
    'first week: four days of training',
    since(TWO_MONTHS, '2026-11-18'),
    { goal: 'habit', daysAWeek: 3, minutes: 10, avoid: ['burpee'] },
    null,
  ],
  [
    'weaker: fewer days, push-ups missed and a lower test',
    weaker,
    { goal: 'stronger', daysAWeek: 3, minutes: 30, avoid: [] },
    null,
  ],
  [
    'holds only: plank up, wall sits sometimes short',
    holds,
    { goal: 'endurance', daysAWeek: 4, minutes: 20, avoid: [] },
    null,
  ],
  [
    'avoids sit-ups, left the last suggestion out of boredom',
    bored,
    { goal: 'habit', daysAWeek: 4, minutes: 20, avoid: ['situp', 'burpee'] },
    lastTime,
  ],
  [
    'arenas only: weekly push-up cycles, a solo the arena replaced before training',
    arenasOnly,
    { goal: 'stronger', daysAWeek: 4, minutes: 20, avoid: [] },
    null,
  ],
];

const simulated = (person: string, { training, months }: Simulated) =>
  months.map(({ reviewOn, before, answer }, index) => ({
    description: `simulated ${person} person, month ${index + 1} up to ${reviewOn}`,
    request: { month: digest(asOf(training, reviewOn), reviewOn), profile: PROFILE, before },
    answer,
  }));

export const SIMULATED = [...simulated('irregular', IRREGULAR), ...simulated('steady', STEADY)];

export const REQUESTS = new Map<string, Case>([
  ...CASES.map(([description, training, profile, before]): [string, Case] => [
    description,
    { month: digest(training, TODAY), profile, before },
  ]),
  ...SIMULATED.map(({ description, request }): [string, Case] => [description, request]),
]);

export const checksOf = (request: Case) => ({
  'numbers from the data': check(request, inventedNumbers),
  'one number a text': check(request, (_, review) => recitedNumbers(review)),
  'no exercise dropped': check(request, (asked, _, next) => exerciseDropped(asked, next)),
  'uses the time': check(request, (asked, _, next) => timeUnused(asked, next)),
  'main training carried forward': check(request, (asked, _, next) =>
    mainTrainingDropped(asked, next),
  ),
  'no quit made up': check(request, quitInvented),
});

export default (): TestCase[] =>
  [...REQUESTS].map(([description, request]) => {
    const checks: Record<string, AssertionValueFunction> = checksOf(request);
    return {
      description,
      vars: { case: description },
      assert: Object.entries(checks).map(([metric, value]) => ({
        type: 'javascript',
        metric,
        value,
      })),
    };
  });
