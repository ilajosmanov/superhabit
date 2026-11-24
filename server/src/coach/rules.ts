import { amountsOf, longestSeconds, sessionsOf, sessionsUpTo, together } from './amounts';
import type { Digest } from './digest';
import { RANGE, unitOf } from '@/challenges/builder';
import { suggestionSchema, type Suggestion } from '@/coach/challenge';
import { MOST_CHALLENGES, onTheirDays, type Next } from '@/coach/next';
import { offered, type Profile } from '@/coach/profile';
import type { Review } from '@/coach/review';
import { isExerciseId, type ExerciseId } from '@/exercises/registry';

const MINUTES_SLACK = 1.25;
const DAYS = 30;
const NEW_EXERCISES = 1;
export const EASY_SET = 3;
export const EASY_SETS = 3;
const UNCLEAR =
  /\b(?:volumes?|tempos?|intensit(?:y|ies)|load(?:s|ed|ing)?|capacit(?:y|ies)|plateau\w*|metrics?|percent\w*)\b|%|[^\P{L}\p{Script=Latin}]+/giu;

type Challenged = Digest['challenges'][number];
type Planned = { month: Digest; profile: Profile; review?: { weaker: ExerciseId[] } };

export const mostlyHard = ({ felt }: Challenged) => felt.hard > felt.easy + felt.okay;

export const byWorkouts = (month: Digest) =>
  [...month.challenges].sort(
    (a, b) => a.workouts - b.workouts || a.startedOn.localeCompare(b.startedOn),
  );

const askedIn = (challenge: Challenged) =>
  Object.entries(challenge.asked).flatMap(([exercise, was]) =>
    isExerciseId(exercise) && was ? [[exercise, was] as const] : [],
  );

export const reasonForLess = ({ month, profile }: Planned, exercise: ExerciseId) =>
  month.challenges.some(
    (challenge) =>
      challenge.leftBecause === 'no_time' ||
      (exercise in challenge.asked &&
        (challenge.leftBecause === 'too_hard' ||
          challenge.leftBecause === 'hurt' ||
          mostlyHard(challenge) ||
          longestSeconds(sessionsUpTo(challenge.plan, challenge, challenge.trainedDays)) >
            profile.minutes * 60)),
  );

type Asking = { set: number; day: number; setBy: string[]; dayBy: string[] };
type Day = ReturnType<typeof together>[number];
type Kind = 'set' | 'day';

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

type Cap = { n: number; why: string };

const higher = <T extends Cap | null>(a: T, b: Cap | null): T | Cap =>
  a === null || (b !== null && b.n > a.n) ? (b ?? a) : a;

function over(exercise: ExerciseId, now: Asking, set: Cap | null, day: Cap | null): string[] {
  const least = RANGE[unitOf(exercise)].min;
  const most = (cap: Cap) => Math.max(cap.n, least);
  if (set && now.set > most(set))
    return [
      `${asks(now.setBy)} ${now.set} ${exercise} in one set, more than ${most(set)}, ${set.why}`,
    ];
  if (day && now.day > most(day))
    return [
      `${asks(now.dayBy)} ${now.day} ${exercise} in a day${now.dayBy.length > 1 ? ' together' : ''}, more than ${most(day)}, ${day.why}`,
    ];
  return [];
}

const fifthAbove = (n: number) => Math.floor((n * 6) / 5);

const numbersOf = ({ month }: Planned, exercise: ExerciseId) =>
  month.exercises.find((other) => other.exercise === exercise);

const latestTest = (request: Planned, exercise: ExerciseId) =>
  numbersOf(request, exercise)
    ?.tests.filter(({ day }) => day >= request.month.from)
    .at(-1)?.amount;

function ceilings(request: Planned, exercise: ExerciseId): Record<Kind, Cap> {
  const numbers = numbersOf(request, exercise);
  const was = numbers?.asked ?? null;
  const tried = numbers?.goalSet ?? null;
  const test = latestTest(request, exercise);
  const lifted =
    test === undefined
      ? null
      : {
          n: Math.ceil((test * 2) / 3),
          why: `two thirds of their latest test of ${test}, rounded up`,
        };
  const stepped =
    was !== null && was.set !== null
      ? { n: fifthAbove(was.set), why: `a fifth above the ${was.set} asked of them in one set` }
      : tried === null
        ? null
        : { n: fifthAbove(tried), why: `a fifth above the ${tried} they did in one set` };
  const set = higher(stepped, lifted) ?? {
    n: EASY_SET * RANGE[unitOf(exercise)].min,
    why: 'an easy start for an exercise with nothing to measure it by',
  };
  if (was === null)
    return {
      set,
      day: {
        n: EASY_SETS * Math.max(set.n, RANGE[unitOf(exercise)].min),
        why: `${EASY_SETS} sets as big as one set may be`,
      },
    };
  const day = {
    n: fifthAbove(was.day),
    why: `a fifth above the ${was.day} asked of them in a day`,
  };
  if (set !== lifted) return { set, day };
  if (was.set === null)
    return { set, day: higher(day, { n: set.n, why: `one set of ${set.why}` }) };
  return {
    set,
    day: {
      n: Math.floor((was.day * set.n) / was.set),
      why: `the ${was.day} asked of them in a day raised as much as one set may after their test of ${test}`,
    },
  };
}

function lowProblems(request: Planned, exercise: ExerciseId, now: Asking): string[] {
  const was = numbersOf(request, exercise)?.asked ?? null;
  const test = latestTest(request, exercise);
  const low = was !== null && now.day * 2 < was.day && !reasonForLess(request, exercise);
  const ignored =
    request.profile.goal === 'stronger' &&
    test !== undefined &&
    now.set * 2 < test &&
    !reasonForLess(request, exercise);
  return [
    ...(ignored
      ? [
          `${asks(now.setBy)} ${now.set} ${exercise} in one set at most, under half their latest test of ${test}, and nothing in their month calls for that little`,
        ]
      : []),
    ...(low
      ? [
          `${asks(now.dayBy)} ${now.day} ${exercise} in a day, below half the ${was.day} asked of them, and nothing in their month calls for going that low`,
        ]
      : []),
  ];
}

function planProblems(request: Planned, suggestions: Suggestion[]): string[] {
  const all = planned(request, suggestions);
  const against = (
    challenges: Challenged[],
    capOf: (challenge: Challenged, exercise: ExerciseId, was: number, kind: Kind) => Cap,
  ) =>
    challenges.flatMap((challenge) =>
      askedIn(challenge).flatMap(([exercise, was]) => {
        const now = all.get(exercise);
        if (!now) return [];
        const cap = (kind: Kind) => {
          const n = was[kind];
          return n === null ? null : capOf(challenge, exercise, n, kind);
        };
        return over(exercise, now, cap('set'), cap('day'));
      }),
    );
  const stayed = (exercise: ExerciseId, kind: Kind) =>
    request.month.challenges
      .filter(({ leftOn }) => leftOn === null)
      .reduce<Cap | null>((most, { name, asked }) => {
        const n = asked[exercise]?.[kind] ?? null;
        return n === null
          ? most
          : higher(most, { n, why: `what "${name}" asked of them, which they did not leave` });
      }, null);
  const known = new Set<string>(request.month.exercises.map(({ exercise }) => exercise));
  const unknown = [...all.keys()].filter((exercise) => !known.has(exercise));
  const seconds = longestSeconds(together(scheduled(request, suggestions)));
  return [
    ...suggestions.flatMap(({ name, days }) =>
      days === DAYS ? [] : [`"${name}" lasts ${days} days, every challenge lasts ${DAYS}`],
    ),
    ...[...all].flatMap(([exercise, now]) => {
      const { set, day } = ceilings(request, exercise);
      return over(exercise, now, set, day);
    }),
    ...against(
      request.month.challenges.filter(({ leftBecause }) => leftBecause === 'too_hard'),
      (challenge, exercise, was, kind) =>
        higher(
          { n: was - 1, why: `they left "${challenge.name}" as too hard at ${was}` },
          stayed(exercise, kind),
        ),
    ),
    ...against(request.month.challenges.filter(mostlyHard), (challenge, _, was) => ({
      n: was,
      why: `what "${challenge.name}" asked, which felt mostly hard`,
    })),
    ...(unknown.length > NEW_EXERCISES
      ? [
          `the plan brings in ${unknown.length} exercises they have not trained (${unknown.join(', ')}), at most ${NEW_EXERCISES}`,
        ]
      : []),
    ...(seconds > request.profile.minutes * 60 * MINUTES_SLACK
      ? [
          `all the challenges together take about ${Math.round(seconds / 60)} minutes a day, not ${request.profile.minutes}`,
        ]
      : []),
  ];
}

const unclear = (texts: string[]) =>
  texts.flatMap((text) => (text.match(UNCLEAR) ?? []).map((word) => `says "${word}"`));

export const shownTexts = (review: Review) => [
  review.summary,
  review.shape,
  ...[...review.stronger, ...review.same, ...review.weaker].map(({ text }) => text),
  review.focus,
];

export const reviewTexts = (review: Review) => [...shownTexts(review), review.remember];

export const nextTexts = (next: Next) => next.suggestions.flatMap(({ name, why }) => [name, why]);

export const reviewProblems = (review: Review) => unclear(reviewTexts(review));

const valid = ({ suggestions }: Next) =>
  suggestions.filter((suggestion) => suggestionSchema.safeParse(suggestion).success);

export const workoutSeconds = (request: Planned, next: Next) =>
  longestSeconds(together(scheduled(request, valid(next))));

export const lastGoal = ({ days }: Pick<Digest['exercises'][number], 'days'>) =>
  days.findLast(({ goalSet }) => goalSet !== null)?.goalSet ?? null;

function restartProblems(request: Planned, days: Day[]): string[] {
  const first = amountsOf(days.slice(0, 1));
  const totals = request.month.challenges.filter(({ dailyTotal }) => dailyTotal);
  return request.month.exercises.flatMap((numbers) => {
    const { exercise, missedGoals, asked } = numbers;
    const start = first.get(exercise);
    const last = lastGoal(numbers);
    return start &&
      asked &&
      asked.set !== null &&
      last !== null &&
      !totals.some((challenge) => exercise in challenge.asked) &&
      start.set < last &&
      start.day < asked.day &&
      missedGoals === 0 &&
      !reasonForLess(request, exercise)
      ? [
          `${exercise} starts at ${start.set}, below the ${last} they last reached: start there or higher`,
        ]
      : [];
  });
}

function thinProblems({ month, profile }: Planned, suggestions: Suggestion[], seconds: number) {
  const known = new Set<string>(month.exercises.map(({ exercise }) => exercise));
  const planned = new Set(
    suggestions.flatMap(({ plan }) => plan.steps.map(({ exercise }) => exercise)),
  );
  const brandNew = [...planned].some((exercise) => !known.has(exercise));
  const addable = offered.options.some(
    (exercise) => !planned.has(exercise) && !profile.avoid.includes(exercise),
  );
  return profile.goal !== 'habit' &&
    seconds * 2 < profile.minutes * 60 &&
    !brandNew &&
    addable &&
    suggestions.length < MOST_CHALLENGES
    ? [
        `all the challenges together take about ${Math.floor(seconds / 60)} of their ${profile.minutes} minutes: bring the day to at least ${Math.ceil(profile.minutes / 2)} with more rounds of what they keep, an exercise from the 30 days before, or one new exercise at an easy start`,
      ]
    : [];
}

export const tooMuch = (request: Planned, next: Next) => [
  ...unclear(nextTexts(next)),
  ...planProblems(request, valid(next)),
];

export function tooLittle(request: Planned, next: Next): string[] {
  const suggestions = valid(next);
  const days = together(scheduled(request, suggestions));
  return [
    ...[...planned(request, suggestions)].flatMap(([exercise, now]) =>
      lowProblems(request, exercise, now),
    ),
    ...restartProblems(request, days),
    ...thinProblems(request, suggestions, longestSeconds(days)),
    ...(request.review?.weaker ?? [])
      .filter(
        (exercise) =>
          !request.profile.avoid.includes(exercise) &&
          !request.month.challenges.some(
            (challenge) => challenge.leftOn !== null && exercise in challenge.asked,
          ) &&
          !suggestions.some(({ plan }) => plan.steps.some((step) => step.exercise === exercise)),
      )
      .map(
        (exercise) =>
          `the look back said ${exercise} went worse, and the plan has no ${exercise}: give it a challenge they can finish`,
      ),
  ];
}
