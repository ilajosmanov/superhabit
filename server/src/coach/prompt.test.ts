import { describe, expect, it } from 'vite-plus/test';

import { exerciseDropped } from '../../evals/checks';
import { REQUESTS } from '../../evals/coach-cases';
import { CROSSED, crossed } from './__fixtures__/crossed';
import { daysFrom, each, ran } from './__fixtures__/ran';
import { TODAY, TWO_MONTHS } from './__fixtures__/two-months';
import { digest } from './digest';
import { told, type NextRequest } from './prompt';
import { tooLittle, tooMuch, witness, workoutSeconds } from './rules';
import { RANGE, unitOf } from '@/challenges/builder';
import type { Suggestion } from '@/coach/challenge';
import { nextOf } from '@/coach/next';
import type { ExerciseId } from '@/exercises/registry';

const review = { focus: 'Steady', stronger: [], same: [], weaker: [], remember: '' };

const sets = (name: string, count: number, exercise: ExerciseId, amount: number): Suggestion => ({
  name,
  days: 30,
  plan: {
    shape: 'rounds',
    rounds: count,
    steps: [{ exercise, amount, growTo: null, test: false }],
  },
  rest: 0,
  why: 'One change.',
});

function dayOf(exercise: ExerciseId, total: number, most: number): Suggestion[] | null {
  const { min } = RANGE[unitOf(exercise)];
  const count = Math.ceil(total / Math.min(most, RANGE[unitOf(exercise)].max));
  const each = Math.floor(total / count);
  const bigger = total - each * count;
  if (each < min || count - bigger > 20 || bigger > 20) return null;
  return [
    ...(count > bigger ? [sets('Even', count - bigger, exercise, each)] : []),
    ...(bigger > 0 ? [sets('One more', bigger, exercise, each + 1)] : []),
  ];
}

const inRange = (exercise: ExerciseId, n: number) =>
  n >= RANGE[unitOf(exercise)].min && n <= RANGE[unitOf(exercise)].max;

const about = (problems: string[], exercise: ExerciseId, what: string) =>
  problems.filter((problem) => problem.includes(` ${exercise} ${what}`));

const cases = [...REQUESTS].flatMap(([description, request]) => {
  const asked: NextRequest = { ...request, review };
  return told(asked).month.exercises.map(({ exercise, limits }) => ({
    name: `${description}: ${exercise}`,
    request: asked,
    exercise,
    limits,
  }));
});

describe('the limits the plan is told are the limits it is refused by', () => {
  it.each(cases)('$name', ({ request, exercise, limits }) => {
    const much = (...suggestions: Suggestion[]) => tooMuch(request, { suggestions });
    const little = (...suggestions: Suggestion[]) => tooLittle(request, { suggestions });
    const { most, least } = limits;

    if (inRange(exercise, most.set))
      expect(about(much(sets('At most', 1, exercise, most.set)), exercise, 'in')).toEqual([]);
    if (inRange(exercise, most.set + 1))
      expect(
        about(much(sets('Past', 1, exercise, most.set + 1)), exercise, 'in one set,'),
      ).not.toEqual([]);

    const full = dayOf(exercise, most.day, most.set);
    if (full) expect(about(much(...full), exercise, 'in')).toEqual([]);
    const past = dayOf(exercise, most.day + 1, most.set);
    if (past) expect(about(much(...past), exercise, 'in a day')).not.toEqual([]);

    if (least.set !== null && inRange(exercise, least.set)) {
      expect(
        about(little(sets('At least', 1, exercise, least.set)), exercise, 'in one set at most'),
      ).toEqual([]);
      if (inRange(exercise, least.set - 1))
        expect(
          about(little(sets('Under', 1, exercise, least.set - 1)), exercise, 'in one set at most'),
        ).not.toEqual([]);
    }

    if (least.day !== null) {
      const enough = dayOf(exercise, least.day, most.set);
      if (enough) expect(about(little(...enough), exercise, 'in a day, below')).toEqual([]);
      const under = dayOf(exercise, least.day - 1, most.set);
      if (under) expect(about(little(...under), exercise, 'in a day, below')).not.toEqual([]);
    }

    if (least.start !== null && inRange(exercise, least.start)) {
      const starts = (amount: number) =>
        little(sets('Start', 1, exercise, amount)).filter((problem) =>
          problem.startsWith(`${exercise} starts at`),
        );
      expect(starts(least.start)).toEqual([]);
      if (inRange(exercise, least.start - 1)) expect(starts(least.start - 1)).not.toEqual([]);
    }
  });

  it('tells lunges left as too hard at 12 a day of 3 sets the less they asked, and no floor', () => {
    const month = digest(TWO_MONTHS, TODAY);
    const lunges = told({
      month,
      profile: { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
      review,
      before: null,
    }).month.exercises.find(({ exercise }) => exercise === 'lunge');
    expect(lunges?.limits).toEqual({
      most: { set: 11, day: 35 },
      least: { set: null, day: null, start: null },
    });
  });

  it('checks a case of every kind of limit', () => {
    const kinds = (pick: (limits: (typeof cases)[number]['limits']) => number | null) =>
      cases.filter(({ limits }) => pick(limits) !== null).length;
    expect(kinds(({ least }) => least.set)).toBeGreaterThan(0);
    expect(kinds(({ least }) => least.day)).toBeGreaterThan(0);
    expect(kinds(({ least }) => least.start)).toBeGreaterThan(0);
  });
});

describe('the workout and main training the plan is told are the ones it is refused by', () => {
  const requests = [...REQUESTS].map(([description, request]) => ({
    description,
    request: { ...request, review },
  }));
  const lasting = (seconds: number) => dayOf('plank', seconds, RANGE.seconds.max) ?? [];

  it.each(requests)('$description', ({ request }) => {
    const { workoutSeconds, main } = told(request);
    const long = (suggestions: Suggestion[]) =>
      tooMuch(request, { suggestions }).filter((problem) =>
        problem.includes('most of "workoutSeconds"'),
      );
    const short = (suggestions: Suggestion[]) =>
      tooLittle(request, { suggestions }).filter((problem) => problem.includes('"workoutSeconds"'));
    expect(long(lasting(workoutSeconds.most))).toEqual([]);
    expect(long(lasting(workoutSeconds.most + 1))).not.toEqual([]);
    if (workoutSeconds.least === null) expect(short(lasting(60))).toEqual([]);
    else {
      expect(short(lasting(workoutSeconds.least))).toEqual([]);
      expect(short(lasting(workoutSeconds.least - 1))).not.toEqual([]);
    }

    const carried = (cut: number, rounds: number) =>
      tooLittle(request, {
        suggestions: [
          {
            ...sets('Main', 1, 'squat', 5),
            plan: {
              shape: 'rounds',
              rounds,
              steps: (main?.with ?? []).map((exercise, i) => {
                const { set, day } = main?.least[exercise] ?? { set: null, day: 0 };
                return {
                  exercise,
                  amount:
                    Math.max(RANGE[unitOf(exercise)].min, set ?? 0, Math.ceil(day / rounds)) -
                    (i === 0 ? cut : 0),
                  growTo: null,
                  test: main?.test ?? false,
                };
              }),
            },
          },
        ],
      }).filter((problem) => problem.startsWith('no challenge carries'));
    const rounds = main?.rounds ?? 1;
    expect(carried(0, rounds)).toEqual([]);
    if (main !== null) expect(carried(1, rounds)).not.toEqual([]);
    if (rounds > 1) expect(carried(0, rounds - 1)).not.toEqual([]);
  });

  it('checks a case with main training and one without, and one held to its rounds', () => {
    const mains = requests.map(({ request }) => told(request).main);
    expect(mains.filter((main) => main === null).length).toBeGreaterThan(0);
    expect(mains.filter((main) => main !== null).length).toBeGreaterThan(0);
    expect(mains.filter((main) => (main?.rounds ?? 1) > 1).length).toBeGreaterThan(0);
  });
});

describe('the exercises the plan is told to keep are the ones it is refused for dropping', () => {
  const requests = [...REQUESTS].map(([description, request]) => ({
    description,
    request: { ...request, review },
  }));
  const keeping = (exercises: ExerciseId[]) => ({
    suggestions: exercises.map((exercise) =>
      sets('Keep', 1, exercise, RANGE[unitOf(exercise)].min),
    ),
  });

  it.each(requests)('$description', ({ request }) => {
    const { keep } = told(request);
    const refused = (exercises: ExerciseId[]) =>
      tooLittle(request, keeping(exercises)).filter((problem) =>
        problem.endsWith('keep it in a challenge'),
      );
    expect(refused(keep)).toEqual([]);
    expect(exerciseDropped(request, keeping(keep))).toEqual([]);
    for (const exercise of keep) {
      const without = keep.filter((other) => other !== exercise);
      expect(refused(without)).toEqual([expect.stringContaining(`has no ${exercise},`)]);
      expect(exerciseDropped(request, keeping(without))).toEqual([
        expect.stringContaining(`${exercise},`),
      ]);
    }
  });

  it('checks a case that keeps an exercise and one that lets a trained exercise go', () => {
    const trained = ({ request }: (typeof requests)[number]) =>
      request.month.exercises.filter(({ days }) => days.length >= 3).length;
    expect(requests.some(({ request }) => told(request).keep.length > 0)).toBe(true);
    expect(requests.some((each) => told(each.request).keep.length < trained(each))).toBe(true);
  });
});

describe('every floor the plan is told can be met, under every ceiling and in their minutes', () => {
  const requests = [
    ...[...REQUESTS].map(([description, request]) => ({
      description,
      request: { ...request, review },
    })),
    ...CROSSED.map(([description]) => {
      const { weaker, ...request } = crossed(description);
      return { description, request: { ...request, review: { ...review, weaker } } };
    }),
  ];

  it.each(requests)('$description', ({ request }) => {
    const { month, main, keep, untrained, workoutSeconds: seconds } = told(request);
    const limits = new Map<string, (typeof month.exercises)[number]['limits']>([
      ...month.exercises.map(({ exercise, limits }) => [exercise, limits] as const),
      ...Object.entries(untrained),
    ]);
    const limitsOf = (exercise: ExerciseId) => {
      const found = limits.get(exercise);
      if (!found) throw new Error(`no limits told for ${exercise}`);
      return found;
    };

    for (const { most, least } of limits.values()) {
      expect(least.set ?? 0).toBeLessThanOrEqual(most.set);
      expect(least.start ?? 0).toBeLessThanOrEqual(most.set);
      expect(least.day ?? 0).toBeLessThanOrEqual(most.day);
    }
    const held = new Set<string>(main?.with);
    expect(Object.keys(main?.least ?? {}).filter((exercise) => !held.has(exercise))).toEqual([]);
    const trained = new Set<string>(month.exercises.map(({ exercise }) => exercise));
    expect((main?.with ?? []).filter((exercise) => !trained.has(exercise))).toEqual([]);
    for (const exercise of main?.with ?? []) {
      const least = main?.least[exercise];
      expect(least?.set ?? 0).toBeLessThanOrEqual(limitsOf(exercise).most.set);
      expect(least?.day ?? 0).toBeLessThanOrEqual(limitsOf(exercise).most.day);
    }

    const letGo = request.month.challenges
      .filter(({ leftBecause }) => leftBecause === 'hurt' || leftBecause === 'too_hard')
      .flatMap(({ asked, plan }) => [
        ...Object.keys(asked),
        ...(JSON.stringify(plan).match(/(?<="exercise":")[^"]+/g) ?? []),
      ]);
    const forbidden = new Set<string>([...request.profile.avoid, ...letGo]);
    expect([...(main?.with ?? []), ...keep].filter((exercise) => forbidden.has(exercise))).toEqual(
      [],
    );

    const proof = witness(request);
    expect(
      nextOf(request.month, request.profile)
        .safeParse(proof)
        .error?.issues.map(({ message }) => message) ?? [],
    ).toEqual([]);
    expect(tooMuch(request, proof)).toEqual([]);
    expect(tooLittle(request, proof)).toEqual([]);
    expect(workoutSeconds(request, proof)).toBeGreaterThanOrEqual(seconds.least ?? 0);
  });
});

describe('what the plan is told when floors and ceilings would cross', () => {
  const toldOf = (name: string) => {
    const { weaker, ...request } = crossed(name);
    return told({ ...request, review: { ...review, weaker } });
  };
  const exerciseOf = (name: string, exercise: ExerciseId) =>
    toldOf(name).month.exercises.find((numbers) => numbers.exercise === exercise);

  it('starts squats from the 10 their challenge reached, not from 25 in a one-off or outside any challenge', () => {
    for (const name of [
      'sets of 10 squats, then 25 in a one-off on the last day',
      'sets of 10 squats, then 25 outside any challenge',
    ]) {
      const squats = exerciseOf(name, 'squat');
      expect(squats?.lastGoal).toBe(10);
      expect(squats?.limits).toEqual({
        most: { set: 12, day: 36 },
        least: { set: null, day: 15, start: 10 },
      });
    }
  });

  it('holds push-ups in their main training and lets squats go, and with them its three rounds, when a side challenge of squats felt mostly hard', () => {
    expect(toldOf('a side challenge of squats felt mostly hard').main).toEqual({
      name: 'basics',
      with: ['squat', 'pushup'],
      rounds: null,
      least: { pushup: { set: 10, day: 24 } },
      test: false,
    });
  });

  it('lets every floor go when the floors together no longer fit their ten minutes', () => {
    for (const name of [
      'three challenges of ten minutes on the same days, now ten minutes',
      'six rounds of three exercises, now ten minutes',
    ]) {
      const { month, main } = toldOf(name);
      for (const { limits } of month.exercises)
        expect(limits.least).toEqual({ set: null, day: null, start: null });
      expect(main?.least).toEqual({});
      expect(main?.rounds).toBeNull();
    }
  });

  it('keeps out of main training and keep an exercise from a challenge they left because it hurt, though the challenge only tested it', () => {
    const pushups = toldOf('main training with push-ups, and push-ups left because they hurt');
    expect([pushups.main?.with, pushups.keep]).toEqual([['squat'], ['squat']]);
    expect(toldOf('three days of lunge tests, then left because they hurt').keep).toEqual([
      'squat',
    ]);
  });

  it('carries in main training only the exercises of it they trained, so a plan can carry it without two new exercises', () => {
    expect(
      toldOf('a circuit of push-ups, squats and lunges ended after the push-ups every time').main
        ?.with,
    ).toEqual(['pushup']);
    expect(
      toldOf('a circuit of squats, burpees and jumping jacks with only the squats ever done').main,
    ).toEqual({
      name: 'circuit',
      with: ['squat'],
      rounds: 3,
      least: { squat: { set: 20, day: 48 } },
      test: false,
    });
  });

  it('holds a ladder to its rungs when the ladder fits under the day, though as many sets of its top rung would not', () => {
    expect(toldOf('a ladder of 5, 10, 15 and 20 push-ups, as a habit').main).toEqual({
      name: 'ladder',
      with: ['pushup'],
      rounds: 4,
      least: { pushup: { set: 20, day: 40 } },
      test: false,
    });
    expect(toldOf('a ladder of squats from 5 to 30').main?.rounds).toBe(6);
  });

  it('keeps push-ups in main training and keep after a finisher with them was left as too easy', () => {
    const { main, keep } = toldOf(
      'squats and push-ups on 11 days, and a push-up finisher left as too easy',
    );
    expect([main?.with, keep]).toEqual([
      ['squat', 'pushup'],
      ['squat', 'pushup'],
    ]);
  });

  it('tells the limits of burpees they left as too hard before a single set', () => {
    expect(toldOf('burpees left as too hard before a single set').untrained).toEqual({
      burpee: { most: { set: 9, day: 29 }, least: { set: null, day: null, start: null } },
    });
  });

  it('tells half of what push-ups can fill when they are all they may do: three rounds of at most 12 take 108 seconds and two rests of 90, so a least of 144 and an aim halfway to 288', () => {
    expect(toldOf('push-ups only, ten minutes').workoutSeconds).toEqual({
      least: 144,
      aim: 216,
      most: 750,
    });
    const fives = digest(
      ran({
        pushups: {
          plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 5 } }], rounds: 1 }],
          on: each(daysFrom('2026-11-01', 3), [
            { exercise: 'pushup', goal: { type: 'reps', n: 5 }, reps: 5 },
          ]),
        },
      }),
      TODAY,
    );
    const { profile } = crossed('push-ups only, ten minutes');
    expect(told({ month: fives, profile, review, before: null }).workoutSeconds).toEqual({
      least: 9,
      aim: 13,
      most: 750,
    });
  });

  it('tells a daily total of five push-ups, when push-ups are all they may do, a least that one set of five reaches: a second set would break the day of six', () => {
    expect(
      toldOf(
        'a daily total of five push-ups reached in tries of four and one, push-ups only, ten minutes',
      ).workoutSeconds,
    ).toEqual({ least: 8, aim: 11, most: 750 });
  });
});
