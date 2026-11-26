import { describe, expect, it } from 'vite-plus/test';

import { crossed } from './__fixtures__/crossed';
import {
  kept,
  lighter,
  little,
  logged,
  MAIN_DROPPED,
  ofMonth,
  request,
  rounds,
  testOf,
  thin,
  trainedFor,
  type Planned,
} from './__fixtures__/plans';
import { daysFrom, each, ran, type Ran } from './__fixtures__/ran';
import { TODAY, TURNED_45, TWO_MONTHS } from './__fixtures__/two-months';
import { digest } from './digest';
import type { NextRequest } from './prompt';
import { tooLittle, tooMuch, workoutSeconds } from './rules';
import { unitOf } from '@/challenges/builder';
import { ONE_GO } from '@/challenges/one-go';
import type { LeaveReason } from '@/challenges/leave-reason';
import type { Suggestion } from '@/coach/challenge';
import { WINDOW } from '@/coach/month';
import type { ExerciseId } from '@/exercises/registry';
import { addDays } from '@/lib/day';

describe('the rules after a month of Basics and two small one-offs the day before', () => {
  const turned45: Pick<NextRequest, 'month' | 'profile'> = {
    month: digest(TURNED_45, TODAY),
    profile: { goal: 'stronger', daysAWeek: 3, minutes: 20, avoid: [] },
  };
  const checkIn = (name: string, exercise: ExerciseId, amount: number): Suggestion => ({
    ...rounds(name, 1, []),
    plan: { shape: 'rounds', rounds: 1, steps: [{ exercise, amount, growTo: null, test: true }] },
  });

  it('measures each exercise from the challenge they trained it in most, not from a one-off', () => {
    expect(
      tooMuch(turned45, {
        suggestions: [
          rounds('Basics, one more push-up', 3, [
            { exercise: 'squat', amount: 25 },
            { exercise: 'pushup', amount: 13 },
          ]),
        ],
      }),
    ).toEqual([]);
  });

  it('refuses check-ins far below what they do comfortably, with no reason in their month', () => {
    expect(
      tooLittle(turned45, {
        suggestions: [
          rounds('Easier lunges', 3, [{ exercise: 'lunge', amount: 10 }]),
          checkIn('Push-up check-in', 'pushup', 5),
          checkIn('Plank check-in', 'plank', 20),
        ],
      }),
    ).toEqual([
      '"Push-up check-in" asks 5 pushup in one set at most, under half their latest test of 19, and nothing in their month calls for that little',
      '"Push-up check-in" asks 5 pushup in a day, below half the 36 asked of them, and nothing in their month calls for going that low',
      '"Plank check-in" asks 20 plank in one set at most, under half their latest test of 85, and nothing in their month calls for that little',
      '"Plank check-in" asks 20 plank in a day, below half the 45 asked of them, and nothing in their month calls for going that low',
      'pushup starts at 5, below the 12 they last reached: start there or higher',
      'plank starts at 20, below the 45 they last reached: start there or higher',
      thin(245),
      MAIN_DROPPED,
      kept('squat', 21),
    ]);
  });

  it('refuses squats that start again below the 25 they last reached, and lets them start there and grow', () => {
    expect(
      little(rounds('Squats again', 3, [{ exercise: 'squat', amount: 20, growTo: 26 }])),
    ).toEqual([
      'squat starts at 20, below the 25 they last reached: start there or higher',
      thin(354),
      MAIN_DROPPED,
      kept('pushup', 21),
      kept('plank', 21),
    ]);
    expect(little(rounds('Squats on', 3, [{ exercise: 'squat', amount: 25, growTo: 28 }]))).toEqual(
      [thin(372), MAIN_DROPPED, kept('pushup', 21), kept('plank', 21)],
    );
  });

  it('lets lunges start below what they were asked after they left them as too hard', () => {
    expect(
      tooLittle(turned45, {
        suggestions: [rounds('Lunges, lighter', 3, [{ exercise: 'lunge', amount: 8 }])],
      }),
    ).toEqual([thin(192), MAIN_DROPPED, kept('squat', 21), kept('pushup', 22), kept('plank', 22)]);
  });

  it('refuses a plank cut into sets under half of the 85 they just tested, though the day adds up the same', () => {
    expect(
      little(
        rounds('Basics with plank', 3, [
          { exercise: 'squat', amount: 25 },
          { exercise: 'pushup', amount: 12 },
          { exercise: 'plank', amount: 15 },
        ]),
      ),
    ).toEqual([
      '"Basics with plank" asks 15 plank in one set at most, under half their latest test of 85, and nothing in their month calls for that little',
      thin(498),
      MAIN_DROPPED,
    ]);
  });

  it('refuses their main training cut to one round of three, though every set stays as big', () => {
    expect(
      little(
        rounds('Basics, one round', 1, [
          { exercise: 'squat', amount: 25 },
          { exercise: 'pushup', amount: 12 },
        ]),
        rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 20 }]),
        rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]),
      ),
    ).toEqual([
      '"Basics, one round" asks 25 squat in a day, below half the 75 asked of them, and nothing in their month calls for going that low',
      '"Basics, one round" asks 12 pushup in a day, below half the 36 asked of them, and nothing in their month calls for going that low',
      thin(456, 600, 20, false),
      MAIN_DROPPED,
    ]);
  });

  it('asks for the lunges the look back called weaker when the plan leaves them out, unless they avoid them', () => {
    const basics = rounds('Basics', 3, [
      { exercise: 'squat', amount: 25, test: true },
      { exercise: 'pushup', amount: 12, test: true },
    ]);
    const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]);
    const bridges = rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 15 }]);
    const stayed = {
      ...request.month,
      challenges: request.month.challenges.map((challenge) => ({
        ...challenge,
        leftOn: null,
        leftBecause: null,
      })),
    };
    const weakerLunges = { ...request, month: stayed, review: { weaker: ['lunge' as const] } };
    expect(tooLittle(weakerLunges, { suggestions: [basics, plank, bridges] })).toEqual([
      'the look back said lunge went worse, and the plan has no lunge: give it a challenge they can finish',
      kept('lunge', 4),
    ]);
    expect(tooLittle(weakerLunges, { suggestions: [basics, plank, bridges, lighter] })).toEqual([]);
    const avoided = { ...weakerLunges, profile: { ...request.profile, avoid: ['lunge' as const] } };
    expect(tooLittle(avoided, { suggestions: [basics, plank, bridges] })).toEqual([]);
    const leftLunges = { ...weakerLunges, month: request.month };
    expect(
      tooLittle(leftLunges, { suggestions: [basics, plank, bridges] }).filter((problem) =>
        problem.includes('look back'),
      ),
    ).toEqual([]);
  });

  it('asks for more when the plan fills under half their 20 minutes, though it brings in a new exercise or has four challenges, unless the goal is a habit', () => {
    const basics = rounds('Basics', 3, [
      { exercise: 'squat', amount: 25, test: true },
      { exercise: 'pushup', amount: 12, test: true },
    ]);
    const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]);
    const bridges = rounds('Bridges', 2, [{ exercise: 'glute-bridge', amount: 15 }], 30);
    const oneBridge = rounds('Bridge', 1, [{ exercise: 'glute-bridge', amount: 10 }], 0);
    expect(tooLittle(request, { suggestions: [basics, plank] })).toEqual([thin(498)]);
    expect(tooLittle(request, { suggestions: [basics, plank, bridges] })).toEqual([]);
    expect(tooLittle(request, { suggestions: [basics, plank, oneBridge] })).toEqual([
      thin(528, 600, 20, false),
    ]);
    const shortRests = rounds(
      'Basics',
      3,
      [
        { exercise: 'squat', amount: 25, test: true },
        { exercise: 'pushup', amount: 12, test: true },
      ],
      45,
    );
    const squats = rounds('Squats', 1, [{ exercise: 'squat', amount: 10 }], 0);
    const pushups = rounds('Push-ups', 1, [{ exercise: 'pushup', amount: 5 }], 0);
    expect(tooLittle(request, { suggestions: [shortRests, plank, squats, pushups] })).toEqual([
      thin(513, 600, 20, false),
    ]);
    const habit: Planned = { ...request, profile: { ...request.profile, goal: 'habit' } };
    expect(tooLittle(habit, { suggestions: [basics, plank] })).toEqual([]);
  });

  it('lets an exercise go far below when their month gives a reason', () => {
    expect(
      tooMuch(turned45, {
        suggestions: [rounds('Lunges, half', 3, [{ exercise: 'lunge', amount: 5 }])],
      }),
    ).toEqual([]);
    const noTime: LeaveReason = 'no_time';
    const leftForTime = {
      ...turned45,
      month: {
        ...turned45.month,
        challenges: turned45.month.challenges.map((challenge) => ({
          ...challenge,
          leftBecause: challenge.leftBecause && noTime,
        })),
      },
    };
    expect(
      tooMuch(leftForTime, { suggestions: [checkIn('Push-up check-in', 'pushup', 5)] }),
    ).toEqual([]);
    const longRests: Pick<NextRequest, 'month' | 'profile'> = {
      month: {
        ...turned45.month,
        challenges: turned45.month.challenges.map((challenge) =>
          challenge.name === 'Basics, more push-ups'
            ? {
                ...challenge,
                plan: [
                  {
                    steps: [
                      { exercise: 'squat', goal: { type: 'reps', n: 25 } },
                      { exercise: 'pushup', goal: { type: 'reps', n: 12 } },
                      { exercise: 'rest', goal: { type: 'seconds', n: 300 } },
                    ],
                    rounds: 3,
                  },
                ],
              }
            : challenge,
        ),
      },
      profile: { ...turned45.profile, minutes: 10 },
    };
    expect(tooMuch(longRests, { suggestions: [checkIn('Push-up check-in', 'pushup', 5)] })).toEqual(
      [],
    );
  });
});

describe('tooLittle', () => {
  const little = (month: Planned, ...suggestions: Suggestion[]) =>
    tooLittle(month, { suggestions });
  const goal = (month: Planned, goal: Planned['profile']['goal']): Planned => ({
    ...month,
    profile: { ...month.profile, goal },
  });

  it('holds only the goal "stronger" to half of a test', () => {
    const month = ofMonth(
      ran({ pushups: trainedFor('pushup', 10, 3), test: testOf('pushup', 25) }),
    );
    const sets = rounds('Push-ups', 3, [{ exercise: 'pushup', amount: 10 }]);
    expect(little(goal(month, 'habit'), sets)).toEqual([]);
    expect(little(goal(month, 'endurance'), sets)).not.toContain(
      '"Push-ups" asks 10 pushup in one set at most, under half their latest test of 25, and nothing in their month calls for that little',
    );
    expect(little(month, sets)).toContain(
      '"Push-ups" asks 10 pushup in one set at most, under half their latest test of 25, and nothing in their month calls for that little',
    );
  });

  it('starts again from the goal of the last day they trained, not the month’s highest', () => {
    const month = goal(
      ofMonth(
        ran({
          pushups: {
            plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 15 } }], rounds: 3 }],
            on: {
              ...each(
                daysFrom('2026-11-01', 3),
                Array.from({ length: 3 }, () => logged('pushup', 15)),
              ),
              ...each(
                daysFrom('2026-11-04', 3),
                Array.from({ length: 3 }, () => logged('pushup', 10)),
              ),
            },
          },
        }),
      ),
      'habit',
    );
    const restarts = (suggestion: Suggestion) =>
      little(month, suggestion).filter((problem) => problem.includes(' starts at '));
    expect(restarts(rounds('Push-ups', 3, [{ exercise: 'pushup', amount: 10 }]))).toEqual([]);
    expect(restarts(rounds('Push-ups', 5, [{ exercise: 'pushup', amount: 5 }]))).toEqual([
      'pushup starts at 5, below the 10 they last reached: start there or higher',
    ]);
  });

  it('asks their main training back when a hold they fell short on is cut by more than a small step', () => {
    const roundOf = (wallSit: number) => [
      logged('plank', 40),
      logged('wall-sit', wallSit, { type: 'seconds', n: 45 }),
    ];
    const holds = ran({
      holds: {
        plan: [
          {
            steps: [
              { exercise: 'plank', goal: { type: 'seconds', n: 40 } },
              { exercise: 'wall-sit', goal: { type: 'seconds', n: 45 } },
            ],
            rounds: 3,
          },
        ],
        on: each(daysFrom('2026-11-01', 10), [...roundOf(45), ...roundOf(45), ...roundOf(35)]),
      },
    });
    const month: Planned = {
      month: digest(holds, TODAY),
      profile: { goal: 'endurance', daysAWeek: 4, minutes: 10, avoid: [] },
    };
    const holdsAt = (wallSit: number) =>
      rounds('Steady holds', 3, [
        { exercise: 'plank', amount: 40 },
        { exercise: 'wall-sit', amount: wallSit },
      ]);
    expect(little(month, holdsAt(35))).toEqual([
      'no challenge carries "holds" forward: one challenge of at least 3 rounds with plank at least 40 in one set and 96 in a day and wall-sit at least 36 in one set and 108 in a day',
    ]);
    expect(little(month, holdsAt(36))).toEqual([]);
  });

  it('asks again for a why with a number in neither their month nor the challenges', () => {
    const basics = rounds('Basics', 3, [
      { exercise: 'squat', amount: 25, test: true },
      { exercise: 'pushup', amount: 12, test: true },
    ]);
    const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]);
    const bridges = (why: string) => ({
      ...rounds('Bridges', 2, [{ exercise: 'glute-bridge', amount: 15 }], 30),
      why,
    });
    expect(
      little(request, basics, plank, bridges('Bridges bring the workout closer to 17 minutes.')),
    ).toEqual([
      '"Bridges bring the workout closer to 17 minutes." says 17, a number in neither their month nor the challenges: say what changes with their numbers',
    ]);
    expect(
      little(request, basics, plank, bridges('Two rounds of 15 bridges, new for your legs.')),
    ).toEqual([]);
  });

  it('asks back an exercise trained on 3 or more days that the plan leaves out, unless they avoid it or left a challenge with it', () => {
    const on = (exercise: ExerciseId, count: number) =>
      each(daysFrom('2026-11-01', count), [logged(exercise, 10)]);
    const once = (exercise: ExerciseId) => [
      { steps: [{ exercise, goal: { type: unitOf(exercise), n: 10 } }], rounds: 1 },
    ];
    const month = (lunges: Ran['left']) =>
      goal(
        ofMonth(
          ran({
            squats: { plan: once('squat'), on: on('squat', 3) },
            pushups: { plan: once('pushup'), on: on('pushup', 2) },
            planks: { plan: once('plank'), on: on('plank', 3) },
            lunges: { plan: once('lunge'), on: on('lunge', 4), left: lunges },
          }),
        ),
        'habit',
      );
    const bridges = rounds('Bridges', 1, [{ exercise: 'glute-bridge', amount: 10 }]);
    const dropped = (planned: Planned, ...suggestions: Suggestion[]) =>
      little(planned, ...suggestions).filter((problem) =>
        problem.endsWith('keep it in a challenge'),
      );
    const left = month({ on: '2026-11-10', because: 'too_hard' });

    expect(dropped(left, bridges)).toEqual([kept('squat', 3), kept('plank', 3)]);
    expect(dropped({ ...left, profile: { ...left.profile, avoid: ['plank'] } }, bridges)).toEqual([
      kept('squat', 3),
    ]);
    expect(
      dropped(
        left,
        bridges,
        rounds('Squats and plank', 1, [
          { exercise: 'squat', amount: 10 },
          { exercise: 'plank', amount: 10 },
        ]),
      ),
    ).toEqual([]);
    expect(dropped(month(undefined), bridges)).toContain(kept('lunge', 4));
  });

  it('asks a plan under half their minutes for more only when an exercise they do not avoid is left to add', () => {
    const fives = ran({
      pushups: {
        plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 5 } }], rounds: 1 }],
        on: each(daysFrom('2026-11-01', 3), [logged('pushup', 5)]),
      },
    });
    const onlyPushups: Planned = {
      month: digest(fives, TODAY),
      profile: {
        goal: 'stronger',
        daysAWeek: 3,
        minutes: 10,
        avoid: ONE_GO.filter((exercise) => exercise !== 'pushup'),
      },
    };
    const one = rounds('Push-ups', 1, [{ exercise: 'pushup', amount: 5, test: true }]);
    expect(little(onlyPushups, one)).toEqual([]);
    expect(little({ ...onlyPushups, profile: { ...onlyPushups.profile, avoid: [] } }, one)).toEqual(
      [thin(15, 167, 10)],
    );
  });

  it('names the ways out a first month leaves: lunges under their most a day, no smaller sets and no rest past 90 seconds, nothing from before, and no rest on one round', () => {
    const start = addDays(TODAY, 1 - WINDOW);
    const workouts = TWO_MONTHS.workouts.filter(({ day }) => day >= start);
    const ids = new Set(workouts.map(({ id }) => id));
    const first: Planned = {
      month: digest(
        {
          ...TWO_MONTHS,
          workouts,
          sets: TWO_MONTHS.sets.filter(({ workoutId }) => ids.has(workoutId)),
        },
        TODAY,
      ),
      profile: { goal: 'endurance', daysAWeek: 4, minutes: 30, avoid: [] },
    };
    const basics = rounds('Squats and push-ups', 3, [
      { exercise: 'squat', amount: 25, growTo: 28 },
      { exercise: 'pushup', amount: 12, growTo: 14 },
    ]);
    const plank = rounds('Longer planks', 1, [{ exercise: 'plank', amount: 45, growTo: 57 }]);
    const lunges = rounds('Gentler lunges', 1, [{ exercise: 'lunge', amount: 5 }]);
    const situps = rounds('Easy sit-ups', 1, [{ exercise: 'situp', amount: 15 }]);
    expect(little(first, basics, plank, lunges)).toContain(
      `all the challenges together take about 570 seconds on their longest day, counting each rest as at most 90 seconds, under the 798 of "workoutSeconds": bring the day near their 30 minutes with more of lunge (up to 30 more reps a day), or one new exercise at an easy start; a challenge of one round has no rest, so the rest of "Longer planks" and "Gentler lunges" adds nothing`,
    );
    expect(little(first, basics, plank, lunges, situps)).toContain(
      `all the challenges together take about 615 seconds on their longest day, counting each rest as at most 90 seconds, under the 798 of "workoutSeconds": bring the day near their 30 minutes with more of lunge (up to 30 more reps a day); a challenge of one round has no rest, so the rest of "Longer planks", "Gentler lunges", and "Easy sit-ups" adds nothing`,
    );
    const resting = (rest: number) =>
      workoutSeconds(first, { suggestions: [basics, { ...plank, rest }, { ...lunges, rest }] });
    expect(resting(300)).toBe(resting(0));
  });

  it('names an exercise trained only in the 30 days before, with the room it has', () => {
    const bridges = {
      ...trainedFor('glute-bridge', 15, 3),
      on: each(
        daysFrom('2026-10-01', 10),
        Array.from({ length: 3 }, () => logged('glute-bridge', 15)),
      ),
    };
    const month = ofMonth(ran({ squats: trainedFor('squat', 20, 3), bridges }));
    const squats = rounds('Squats', 3, [{ exercise: 'squat', amount: 20 }]);
    expect(little(month, squats)).toContain(
      'all the challenges together take about 300 seconds on their longest day, counting each rest as at most 90 seconds, under the 513 of "workoutSeconds": bring the day near their 20 minutes with more of glute-bridge (up to 45 more reps a day), or one new exercise at an easy start',
    );
  });
});

describe('main training, checked on the days the phone gives them', () => {
  const month = (daysAWeek: number): Planned => ({
    month: digest(
      ran({
        base: {
          plan: [
            {
              steps: [10, 11, 10].map((n) => ({ exercise: 'pushup', goal: { type: 'reps', n } })),
              rounds: 1,
            },
          ],
          on: each(
            daysFrom('2026-11-01', 10, 2),
            [10, 11, 10].map((n) => logged('pushup', n)),
          ),
        },
      }),
      TODAY,
    ),
    profile: { goal: 'stronger', daysAWeek, minutes: 20, avoid: [] },
  });
  const circuit: Suggestion = {
    ...rounds('Push-up circuit', 1, [
      { exercise: 'pushup', amount: 6, test: true },
      { exercise: 'pushup', amount: 7, test: true },
      { exercise: 'pushup', amount: 5, growTo: 12 },
    ]),
  };
  const dropped = (planned: Planned) =>
    tooLittle(planned, { suggestions: [circuit] }).filter((problem) =>
      problem.startsWith('no challenge carries'),
    );

  it('refuses a circuit whose busiest day reaches 25 push-ups on every day of the month but 24 on two days a week', () => {
    expect(dropped(month(7))).toEqual([]);
    expect(dropped(month(2))).toEqual([
      'no challenge carries "base" forward: one challenge with pushup at least 11 in one set and 25 in a day, ending with a test',
    ]);
  });
});

describe('a challenge they left, read from its plan', () => {
  const lunges = crossed('three days of lunge tests, then left because they hurt');
  const squats = rounds('Squats', 3, [{ exercise: 'squat', amount: 20 }]);

  it('asks no lunges back after three days of lunge tests left because they hurt, though the look back called them weaker', () => {
    expect(
      tooLittle({ ...lunges, review: { weaker: lunges.weaker } }, { suggestions: [squats] }).filter(
        (problem) => problem.includes('lunge'),
      ),
    ).toEqual([]);
  });
});

describe('the ways out a thin plan is told, each one the other rules allow', () => {
  const thinOf = (planned: Planned, ...suggestions: Suggestion[]) =>
    tooLittle(planned, { suggestions }).filter((problem) => problem.includes('"workoutSeconds"'));

  it('offers no more push-ups after they left a challenge with them because they hurt', () => {
    const hurt = crossed('main training with push-ups, and push-ups left because they hurt');
    const [problem] = thinOf(hurt, rounds('Squats', 3, [{ exercise: 'squat', amount: 20 }], 0));
    expect(problem).toMatch(/^all the challenges together take about 180 seconds/);
    expect(problem).not.toContain('pushup');
  });

  it('asks three rounds of 10 push-ups with no rest for half of what push-ups can fill when they are all they may do', () => {
    const pushups = crossed('push-ups only, ten minutes');
    const noRest = rounds('Push-ups', 3, [{ exercise: 'pushup', amount: 10 }], 0);
    expect(thinOf(pushups, noRest)).toEqual([
      'all the challenges together take about 90 seconds on their longest day, counting each rest as at most 90 seconds, under the 144 of "workoutSeconds": bring the day near their 10 minutes with 27 more seconds of rest after each round of "Push-ups"',
    ]);
    expect(thinOf(pushups, { ...noRest, rest: 27 })).toEqual([]);
  });

  it('offers a longer rest only up to 90 seconds a round', () => {
    const basics = (rest: number) =>
      rounds(
        'Basics',
        3,
        [
          { exercise: 'squat', amount: 25, test: true },
          { exercise: 'pushup', amount: 12, test: true },
        ],
        rest,
      );
    const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]);
    const bridges = rounds('Bridges', 2, [{ exercise: 'glute-bridge', amount: 15 }], 0);
    const [problem] = thinOf(request, basics(0), plank, bridges);
    expect(problem).toMatch(/^all the challenges together take about 468 seconds/);
    expect(problem).toContain('66 more seconds of rest after each round of "Basics"');
    expect(problem).not.toContain('of "Bridges"');
    expect(thinOf(request, basics(66), plank, bridges)).toEqual([]);
  });
});

describe('a rest towards half their minutes', () => {
  const basics = (rest: number) =>
    rounds(
      'Basics',
      3,
      [
        { exercise: 'squat', amount: 25, test: true },
        { exercise: 'pushup', amount: 12, test: true },
      ],
      rest,
    );
  const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]);

  it('counts for at most 90 seconds, so five-minute rests do not fill the day', () => {
    expect(workoutSeconds(request, { suggestions: [basics(300), plank] })).toBe(978);
    expect(little(basics(300), plank)).toEqual([thin(558)]);
    expect(little(basics(90), plank)).toEqual([thin(558)]);
  });
});
