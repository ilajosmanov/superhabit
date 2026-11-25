import {
  amountsOf,
  longestSeconds,
  SECONDS_A_REP,
  sessionsOf,
  sessionsUpTo,
  together,
} from './amounts';
import {
  bounds,
  byWorkouts,
  mostlyHard,
  mostOf,
  latestTest,
  numbersOf,
  type Bound,
  type Cap,
  type Challenged,
  type Kind,
  type Planned,
} from './ceilings';
import type { Asked } from './digest';
import { madeUp, nextTexts, numbersFrom, unclear } from './texts';
import { CIRCUIT_MAX, RANGE, ROUNDS_MAX, unitOf } from '@/challenges/builder';
import { challengeOf, suggestionSchema, type Suggestion } from '@/coach/challenge';
import { WINDOW } from '@/coach/month';
import { MOST_CHALLENGES, nextOf, onTheirDays, type Next } from '@/coach/next';
import { offered, type Profile } from '@/coach/profile';
import { isExerciseId, type ExerciseId } from '@/exercises/registry';
import { readChallengePlan } from '@/workout/plan/plan';
import { rungCount } from '@/workout/plan/resolve';

const MINUTES_SLACK = 1.25;
const THIN = 0.5;
export const NORMAL_REST = 90;
const DAYS = 30;
const NEW_EXERCISES = 1;
const KEPT_DAYS = 3;
const either = new Intl.ListFormat('en', { type: 'disjunction' });
const both = new Intl.ListFormat('en');

const partsOf = ({ plan, days, dailyTotal }: Challenged) =>
  readChallengePlan(plan, days, dailyTotal)?.parts ?? [];

const exercisesOf = (challenge: Challenged) =>
  new Set(
    [
      ...partsOf(challenge).flatMap(({ steps }) => steps.map(({ exercise }) => exercise)),
      ...Object.keys(challenge.asked),
    ].filter(isExerciseId),
  );

const leftWith = ({ month }: Planned, exercise: ExerciseId, why: Challenged['leftBecause'][]) =>
  month.challenges.some(
    (challenge) =>
      challenge.leftOn !== null &&
      why.includes(challenge.leftBecause) &&
      exercisesOf(challenge).has(exercise),
  );

const dropped = (request: Planned, exercise: ExerciseId) =>
  request.profile.avoid.includes(exercise) || leftWith(request, exercise, ['hurt', 'too_hard']);

const pushable = (request: Planned, exercise: ExerciseId) =>
  !request.profile.avoid.includes(exercise) && !leftWith(request, exercise, ['hurt']);

const reasonForLess = ({ month, profile }: Planned, exercise: ExerciseId) =>
  month.challenges.some(
    (challenge) =>
      challenge.leftBecause === 'no_time' ||
      ((challenge.leftBecause === 'too_hard' || challenge.leftBecause === 'hurt') &&
        exercisesOf(challenge).has(exercise)) ||
      (exercise in challenge.asked &&
        (mostlyHard(challenge) ||
          longestSeconds(sessionsUpTo(challenge.plan, challenge, challenge.trainedDays)) >
            profile.minutes * 60)),
  );

type Floors = Record<'set' | 'day' | 'start', Cap | null>;
type Limit = { most: Record<Kind, Cap>; least: Floors };
type Main = {
  name: string;
  with: ExerciseId[];
  rounds: number | null;
  least: Partial<Record<ExerciseId, Asked>>;
  test: boolean;
};

const NO_FLOORS: Floors = { set: null, day: null, start: null };

function floorsOf(request: Planned, exercise: ExerciseId): Floors {
  if (reasonForLess(request, exercise)) return NO_FLOORS;
  const numbers = numbersOf(request, exercise);
  const was = numbers?.asked ?? null;
  const test = latestTest(request, exercise);
  const last = numbers?.lastGoal ?? null;
  return {
    set:
      request.profile.goal === 'stronger' && test !== undefined
        ? { n: Math.ceil(test / 2), why: `half their latest test of ${test}` }
        : null,
    day:
      was === null ? null : { n: Math.ceil(was.day / 2), why: `half the ${was.day} asked of them` },
    start:
      was !== null &&
      was.set !== null &&
      last !== null &&
      numbers?.missedGoals === 0 &&
      !request.month.challenges.some(({ dailyTotal, asked }) => dailyTotal && exercise in asked)
        ? { n: last, why: `the ${last} they last reached` }
        : null,
  };
}

const limitOf = (request: Planned, exercise: ExerciseId): Limit => ({
  most: mostOf(request, exercise),
  least: floorsOf(request, exercise),
});

const fourFifths = (n: number) => Math.ceil((n * 4) / 5);

const coreOf = (challenge: Challenged) =>
  partsOf(challenge)
    .map((part) => ({
      exercises: part.steps.flatMap(({ exercise, goal }) =>
        exercise === 'rest' || goal.type === 'max' ? [] : [exercise],
      ),
      rounds: part.ladder ? rungCount(part.ladder) : part.rounds,
      ladder: part.ladder !== undefined,
    }))
    .reduce<{ exercises: ExerciseId[]; rounds: number; ladder: boolean }>(
      (most, core) => (core.exercises.length > most.exercises.length ? core : most),
      { exercises: [], rounds: 1, ladder: false },
    );

const mainChallenge = (request: Planned) => {
  const main = byWorkouts(request.month).at(-1);
  return !main || main.leftOn !== null || mostlyHard(main) ? null : main;
};

function mainOf(request: Planned, at: (exercise: ExerciseId) => Limit): Main | null {
  const main = mainChallenge(request);
  if (!main) return null;
  const { exercises, rounds } = coreOf(main);
  const core = [...new Set(exercises)].filter(
    (exercise) => numbersOf(request, exercise) && !dropped(request, exercise),
  );
  if (core.length === 0) return null;
  const leastOf = (exercise: ExerciseId): [ExerciseId, Asked][] => {
    const was = main.asked[exercise];
    const { most, least } = at(exercise);
    if (!was) return [];
    const set = was.set === null ? null : Math.max(fourFifths(was.set), least.start?.n ?? 0);
    const day = fourFifths(was.day);
    return (set ?? 0) <= most.set.n && day <= most.day.n ? [[exercise, { set, day }]] : [];
  };
  return {
    name: main.name,
    with: core,
    rounds,
    least: Object.fromEntries(core.flatMap(leastOf)),
    test: request.profile.goal === 'stronger',
  };
}

export const workoutBounds = ({ goal, minutes }: Profile) => ({
  least: goal === 'habit' ? null : Math.ceil(minutes * 60 * THIN),
  most: Math.floor(minutes * 60 * MINUTES_SLACK),
});

const secondsOf = (exercise: ExerciseId, n: number) =>
  (unitOf(exercise) === 'reps' ? SECONDS_A_REP : 1) * n;

type Told = {
  exercises: Map<ExerciseId, Limit>;
  main: Main | null;
  keep: ExerciseId[];
  weaker: ExerciseId[];
  workout: { least: number | null; aim: number | null; most: number };
};
type Stage = Pick<Told, 'exercises' | 'main'> & { ladder: boolean };

const HALVINGS = 6;

function doing(request: Planned, at: (exercise: ExerciseId) => Limit) {
  const work = (exercise: ExerciseId) => secondsOf(exercise, at(exercise).most.day.n);
  const known = request.month.exercises.map(({ exercise }) => exercise);
  const [fresh] = offered.options
    .filter((exercise) => !known.includes(exercise) && pushable(request, exercise))
    .sort((a, b) => work(b) - work(a));
  return [...known.filter((exercise) => pushable(request, exercise)), ...(fresh ? [fresh] : [])];
}

const reachOf = (request: Planned, at: (exercise: ExerciseId) => Limit) =>
  doing(request, at).reduce((sum, exercise) => {
    const { set, day } = at(exercise).most;
    const rounds = Math.min(
      ROUNDS_MAX,
      Math.ceil(day.n / set.n),
      Math.floor(day.n / RANGE[unitOf(exercise)].min),
    );
    return sum + secondsOf(exercise, Math.min(day.n, rounds * set.n)) + (rounds - 1) * NORMAL_REST;
  }, 0);

function proofOf(request: Planned, told: Told, ladder: boolean, fill: number): Suggestion[] | null {
  const { main } = told;
  const at = (exercise: ExerciseId) => told.exercises.get(exercise) ?? limitOf(request, exercise);
  const cap = (exercise: ExerciseId) =>
    Math.min(at(exercise).most.set.n, RANGE[unitOf(exercise)].max);
  const need = (exercise: ExerciseId) => {
    const { least } = at(exercise);
    const held = main?.least[exercise];
    return {
      set: Math.max(
        RANGE[unitOf(exercise)].min,
        least.set?.n ?? 0,
        least.start?.n ?? 0,
        held?.set ?? 0,
      ),
      day: Math.max(least.day?.n ?? 0, held?.day ?? 0),
    };
  };
  const fewest = (exercise: ExerciseId) =>
    Math.max(1, Math.ceil(need(exercise).day / cap(exercise)));
  const fullest = (exercise: ExerciseId) => {
    const { day } = at(exercise).most;
    return Math.min(
      ROUNDS_MAX,
      Math.ceil(day.n / cap(exercise)),
      Math.floor(day.n / need(exercise).set),
    );
  };
  const between = (low: number, high: number) => low + Math.floor(fill * Math.max(0, high - low));
  const rest = Math.round(fill * NORMAL_REST);
  const why = 'On every floor.';
  const rounds = (name: string, exercises: ExerciseId[], test: boolean, least = 1): Suggestion => {
    const count = between(
      Math.max(least, ...exercises.map(fewest)),
      Math.min(...exercises.map(fullest)),
    );
    return {
      name,
      days: DAYS,
      plan: {
        shape: 'rounds',
        rounds: count,
        steps: exercises.map((exercise) => ({
          exercise,
          amount: between(
            Math.max(need(exercise).set, Math.ceil(need(exercise).day / count)),
            Math.min(cap(exercise), Math.floor(at(exercise).most.day.n / count)),
          ),
          growTo: null,
          test,
        })),
      },
      rest: count > 1 ? rest : 0,
      why,
    };
  };
  const climbing = (exercises: ExerciseId[], rungs: number): Suggestion | null => {
    const steps = exercises.map((exercise) => {
      const { set, day } = need(exercise);
      const climb = Math.min(
        Math.floor((set - RANGE[unitOf(exercise)].min) / (rungs - 1)),
        Math.floor((rungs * set - day) / ((rungs * (rungs - 1)) / 2)),
      );
      return { exercise, first: set - climb * (rungs - 1), climb };
    });
    return steps.every(({ climb }) => climb > 0)
      ? {
          name: 'Main training',
          days: DAYS,
          plan: { shape: 'ladder', order: 'up', top: rungs, steps },
          rest,
          why,
        }
      : null;
  };
  const carried =
    main &&
    (ladder && main.rounds !== null
      ? climbing(main.with, main.rounds)
      : rounds('Main training', main.with, main.test, main.rounds ?? 1));
  if (main && !carried) return null;
  const grouped = (exercises: ExerciseId[]) =>
    [...Map.groupBy(exercises, fewest).values()].flatMap((group) =>
      Array.from({ length: Math.ceil(group.length / CIRCUIT_MAX) }, (_, i) =>
        rounds('Kept', group.slice(i * CIRCUIT_MAX, (i + 1) * CIRCUIT_MAX), false),
      ),
    );
  const placed = new Set<ExerciseId>(main?.with);
  const required = [...new Set([...told.keep, ...told.weaker])].filter((e) => !placed.has(e));
  const floors = [...(carried ? [carried] : []), ...grouped(required)];
  const extra =
    fill === 0
      ? []
      : doing(request, at).filter(
          (exercise) => !placed.has(exercise) && !required.includes(exercise),
        );
  return floors.length > MOST_CHALLENGES
    ? null
    : [...floors, ...grouped(extra)].slice(0, MOST_CHALLENGES);
}

const holds = (request: Planned, told: Told, suggestions: Suggestion[]) =>
  suggestions.length === 0 ||
  (nextOf(request.month, request.profile).safeParse({ suggestions }).success &&
    planProblems(request, suggestions).length === 0 &&
    shortOf(request, told, suggestions).length === 0);

function fullestOf<T>(plan: (fill: number) => T | null): T | null {
  const full = plan(1);
  if (full) return full;
  let [low, high, found] = [0, 1, plan(0)];
  for (let i = 0; found && i < HALVINGS; i += 1) {
    const middle = (low + high) / 2;
    const tried = plan(middle);
    if (tried) [low, found] = [middle, tried];
    else high = middle;
  }
  return found;
}

function limitsOf(request: Planned) {
  const told = [
    ...new Set([
      ...request.month.exercises.map(({ exercise }) => exercise),
      ...request.month.challenges.flatMap((challenge) => [...exercisesOf(challenge)]),
    ]),
  ];
  const exercises = new Map(told.map((exercise) => [exercise, limitOf(request, exercise)]));
  const at = (exercise: ExerciseId) => exercises.get(exercise) ?? limitOf(request, exercise);
  const main = mainOf(request, at);
  const keep = request.month.exercises
    .filter(({ exercise, days }) => days.length >= KEPT_DAYS && !dropped(request, exercise))
    .map(({ exercise }) => exercise);
  const weaker = (request.review?.weaker ?? []).filter((exercise) => !dropped(request, exercise));
  const { least, most } = workoutBounds(request.profile);
  const bare = new Map(
    [...exercises].map(([exercise, { most }]) => [exercise, { most, least: NO_FLOORS }]),
  );
  const challenge = mainChallenge(request);
  const climbs = main !== null && challenge !== null && coreOf(challenge).ladder;
  const stages: Stage[] = [
    ...(climbs ? [{ exercises, main, ladder: true }] : []),
    { exercises, main, ladder: false },
    { exercises, main: main && { ...main, rounds: null }, ladder: false },
    { exercises: bare, main: main && { ...main, rounds: null, least: {} }, ladder: false },
    { exercises: bare, main: null, ladder: false },
  ];
  const untimed = (stage: Stage): Told => ({
    ...stage,
    keep,
    weaker,
    workout: { least: null, aim: null, most },
  });
  const plannedAt = (stage: Stage, fill: number) => {
    const plan = proofOf(request, untimed(stage), stage.ladder, fill);
    return plan && holds(request, untimed(stage), plan) ? plan : null;
  };
  const standing = stages.find((stage) => plannedAt(stage, 0)) ?? stages[stages.length - 1];
  const proof = fullestOf((fill) => plannedAt(standing, fill)) ?? [];
  const reach = reachOf(request, at);
  const proven = longestSeconds(together(scheduled(request, proof)), NORMAL_REST);
  const held =
    least === null || reach === 0 || proven === 0
      ? null
      : Math.min(least, Math.ceil(reach * THIN), proven);
  return {
    exercises: standing.exercises,
    main: standing.main,
    keep,
    weaker,
    workout: {
      least: held,
      aim: held === null ? null : Math.floor((held + Math.min(most, reach)) / 2),
      most,
    },
    proof,
  };
}

const toldOf = ({ most, least }: Limit) => ({
  most: { set: most.set.n, day: most.day.n },
  least: { set: least.set?.n ?? null, day: least.day?.n ?? null, start: least.start?.n ?? null },
});

export function toldLimits(request: Planned) {
  const { exercises, main, keep, workout } = limitsOf(request);
  return {
    workout,
    main,
    keep,
    limits: (exercise: ExerciseId) => toldOf(exercises.get(exercise) ?? limitOf(request, exercise)),
    untrained: [...exercises.keys()].filter((exercise) => !numbersOf(request, exercise)),
  };
}

export const mainTraining = (request: Planned) => limitsOf(request).main;

export const workoutLimits = (request: Planned) => limitsOf(request).workout;

export const witness = (request: Planned): Next => ({ suggestions: limitsOf(request).proof });

type Asking = { set: number; day: number; setBy: string[]; dayBy: string[] };
type Day = ReturnType<typeof together>[number];

const scheduled = ({ month, profile }: Planned, suggestions: Suggestion[]) =>
  suggestions.map(onTheirDays(month, profile));

function planned(request: Planned, suggestions: Suggestion[]) {
  const challenges = scheduled(request, suggestions);
  const own = challenges.map((challenge, i) => ({
    name: `"${suggestions[i].name}"`,
    amounts: amountsOf(sessionsOf(challenge)),
  }));
  const named = (has: (amounts: (typeof own)[number]['amounts']) => boolean) =>
    own.filter(({ amounts }) => has(amounts)).map(({ name }) => name);
  return new Map(
    [...amountsOf(together(challenges))].map(([exercise, { set, day }]): [ExerciseId, Asking] => [
      exercise,
      {
        set,
        day,
        setBy: named((amounts) => amounts.get(exercise)?.set === set),
        dayBy: named((amounts) => amounts.has(exercise)),
      },
    ]),
  );
}

const asks = (names: string[]) => `${names.join(' and ')} ask${names.length === 1 ? 's' : ''}`;

function over(now: Asking, { exercise, set, day }: Bound): string[] {
  if (set && now.set > set.n)
    return [`${asks(now.setBy)} ${now.set} ${exercise} in one set, more than ${set.n}, ${set.why}`];
  if (day && now.day > day.n)
    return [
      `${asks(now.dayBy)} ${now.day} ${exercise} in a day${now.dayBy.length > 1 ? ' together' : ''}, more than ${day.n}, ${day.why}`,
    ];
  return [];
}

function lowProblems(least: Floors, exercise: ExerciseId, now: Asking): string[] {
  return [
    ...(least.set && now.set < least.set.n
      ? [
          `${asks(now.setBy)} ${now.set} ${exercise} in one set at most, under ${least.set.why}, and nothing in their month calls for that little`,
        ]
      : []),
    ...(least.day && now.day < least.day.n
      ? [
          `${asks(now.dayBy)} ${now.day} ${exercise} in a day, below ${least.day.why}, and nothing in their month calls for going that low`,
        ]
      : []),
  ];
}

function longProblems(request: Planned, suggestions: Suggestion[], seconds: number): string[] {
  const { most } = workoutBounds(request.profile);
  if (seconds <= most) return [];
  const cut = seconds - most;
  const resting = suggestions.flatMap(({ name, plan, rest }) => {
    if (plan.shape !== 'rounds' || plan.rounds < 2) return [];
    const less = Math.ceil(cut / (plan.rounds - 1));
    return less <= rest ? [`${less} seconds less rest after each round of "${name}"`] : [];
  });
  return [
    `all the challenges together take about ${seconds} seconds on their longest day, over the ${most} most of "workoutSeconds", counting a rest after every round but the last: cut at least ${cut} seconds, with ${either.format([...resting, 'fewer rounds'])}`,
  ];
}

function planProblems(request: Planned, suggestions: Suggestion[]): string[] {
  const all = planned(request, suggestions);
  const known = new Set<string>(request.month.exercises.map(({ exercise }) => exercise));
  const unknown = [...all.keys()].filter((exercise) => !known.has(exercise));
  const seconds = longestSeconds(together(scheduled(request, suggestions)));
  return [
    ...suggestions.flatMap(({ name, days }) =>
      days === DAYS ? [] : [`"${name}" lasts ${days} days, every challenge lasts ${DAYS}`],
    ),
    ...bounds(request, [...all.keys()]).flatMap((bound) => {
      const now = all.get(bound.exercise);
      return now ? over(now, bound) : [];
    }),
    ...(unknown.length > NEW_EXERCISES
      ? [
          `the plan brings in ${unknown.length} exercises they have not trained (${unknown.join(', ')}), at most ${NEW_EXERCISES}`,
        ]
      : []),
    ...longProblems(request, suggestions, seconds),
  ];
}

const valid = ({ suggestions }: Next) =>
  suggestions.filter((suggestion) => suggestionSchema.safeParse(suggestion).success);

export const workoutSeconds = (request: Planned, next: Next) =>
  longestSeconds(together(scheduled(request, valid(next))));

function restartProblems(request: Planned, told: Told, days: Day[]): string[] {
  const first = amountsOf(days.slice(0, 1));
  return request.month.exercises.flatMap(({ exercise, asked }) => {
    const start = first.get(exercise);
    const least = told.exercises.get(exercise)?.least.start;
    return start && asked && least && start.set < least.n && start.day < asked.day
      ? [`${exercise} starts at ${start.set}, below ${least.why}: start there or higher`]
      : [];
  });
}

function thinProblems(request: Planned, told: Told, suggestions: Suggestion[], seconds: number) {
  const { month, profile } = request;
  const { least } = told.workout;
  if (least === null || seconds >= least) return [];
  const known = new Set<string>(month.exercises.map(({ exercise }) => exercise));
  const now = planned(request, suggestions);
  const brandNew = [...now.keys()].some((exercise) => !known.has(exercise));
  const more = month.exercises
    .filter(({ exercise }) => pushable(request, exercise))
    .flatMap(({ exercise }) => {
      const limit = told.exercises.get(exercise);
      if (!limit) return [];
      const { set, day } = now.get(exercise) ?? { set: 0, day: 0 };
      const left = limit.most.day.n - day;
      return left >= Math.max(set, RANGE[unitOf(exercise)].min) ? [{ exercise, left }] : [];
    });
  const resting = suggestions.flatMap(({ name, plan, rest }) => {
    if (plan.shape !== 'rounds' || plan.rounds < 2) return [];
    const more = Math.ceil((least - seconds) / (plan.rounds - 1));
    return rest + more <= NORMAL_REST
      ? [`${more} more seconds of rest after each round of "${name}"`]
      : [];
  });
  const oneRound = suggestions.filter(
    ({ plan, rest }) => plan.shape === 'rounds' && plan.rounds === 1 && rest > 0,
  );
  const ways = [
    ...(more.length
      ? [
          `more of ${either.format(more.map(({ exercise, left }) => `${exercise} (up to ${left} more ${unitOf(exercise)} a day)`))}`,
        ]
      : []),
    ...(!brandNew &&
    suggestions.length < MOST_CHALLENGES &&
    offered.options.some((exercise) => !known.has(exercise) && pushable(request, exercise))
      ? ['one new exercise at an easy start']
      : []),
    ...(resting.length ? [either.format(resting)] : []),
  ];
  return [
    `all the challenges together take about ${seconds} seconds on their longest day, counting each rest as at most ${NORMAL_REST} seconds, under the ${least} of "workoutSeconds": bring the day near their ${profile.minutes} minutes${ways.length ? ` with ${ways.join(', or ')}` : ''}${oneRound.length ? `; a challenge of one round has no rest, so the rest of ${both.format(oneRound.map(({ name }) => `"${name}"`))} adds nothing` : ''}`,
  ];
}

function mainDropped(request: Planned, main: Main | null, suggestions: Suggestion[]): string[] {
  if (!main) return [];
  const challenges = scheduled(request, suggestions);
  const carries = suggestions.some((suggestion, i) => {
    const amounts = amountsOf(sessionsOf(challenges[i]));
    const { plan } = suggestion;
    const tested = plan.shape === 'rounds' && plan.steps.some(({ test }) => test);
    const rounds =
      plan.shape === 'rounds' ? plan.rounds : rungCount({ shape: plan.order, top: plan.top });
    return (
      main.with.every((exercise) => amounts.has(exercise)) &&
      rounds >= (main.rounds ?? 1) &&
      [...amounts].every(([exercise, now]) => {
        const least = main.least[exercise];
        return (
          least === undefined ||
          ((least.set === null || now.set >= least.set) && now.day >= least.day)
        );
      }) &&
      (!main.test || tested)
    );
  });
  const each = main.with.map((exercise) => {
    const least = main.least[exercise];
    return least?.set
      ? `${exercise} at least ${least.set} in one set and ${least.day} in a day`
      : exercise;
  });
  return carries
    ? []
    : [
        `no challenge carries "${main.name}" forward: one challenge ${main.rounds && main.rounds > 1 ? `of at least ${main.rounds} rounds ` : ''}with ${each.join(' and ')}${main.test ? ', ending with a test' : ''}`,
      ];
}

const knownNumbers = (request: Planned, told: Told, suggestions: Suggestion[]) =>
  new Set<number>([
    WINDOW,
    ...numbersFrom(request, ['lastRepsSlower', 'review']),
    ...numbersFrom([[...told.exercises.values()].map(toldOf), told.main, told.workout]),
    ...suggestions.flatMap((suggestion) => [
      ...numbersFrom(suggestion),
      ...[...amountsOf(sessionsOf(challengeOf(suggestion))).values()].flatMap(({ set, day }) => [
        set,
        day,
      ]),
    ]),
  ]);

export const tooMuch = (request: Planned, next: Next) => [
  ...unclear(nextTexts(next)),
  ...planProblems(request, valid(next)),
];

export const tooLittle = (request: Planned, next: Next) =>
  shortOf(request, limitsOf(request), valid(next));

function shortOf(request: Planned, told: Told, suggestions: Suggestion[]): string[] {
  const days = together(scheduled(request, suggestions));
  const inPlan = new Set(
    suggestions.flatMap(({ plan }) => plan.steps.map(({ exercise }) => exercise)),
  );
  return [
    ...[...planned(request, suggestions)].flatMap(([exercise, now]) =>
      lowProblems(told.exercises.get(exercise)?.least ?? NO_FLOORS, exercise, now),
    ),
    ...restartProblems(request, told, days),
    ...thinProblems(request, told, suggestions, longestSeconds(days, NORMAL_REST)),
    ...mainDropped(request, told.main, suggestions),
    ...madeUp(knownNumbers(request, told, suggestions), suggestions),
    ...told.weaker
      .filter((exercise) => !inPlan.has(exercise))
      .map(
        (exercise) =>
          `the look back said ${exercise} went worse, and the plan has no ${exercise}: give it a challenge they can finish`,
      ),
    ...told.keep
      .filter((exercise) => !inPlan.has(exercise))
      .map(
        (exercise) =>
          `the plan has no ${exercise}, which they trained on ${numbersOf(request, exercise)?.days.length} days: keep it in a challenge`,
      ),
  ];
}
