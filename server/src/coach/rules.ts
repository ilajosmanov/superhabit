import { amountsOf, longestSeconds, sessionsOf, sessionsUpTo, type Amounts } from './amounts';
import type { Digest } from './digest';
import type { NextRequest } from './prompt';
import { challengeOf, suggestionSchema, type Suggestion } from '@/coach/challenge';
import type { Next } from '@/coach/next';
import type { Review } from '@/coach/review';

const STEP = 1.2;
const FAR_BELOW = 0.5;
const MINUTES_SLACK = 1.5;
const UNCLEAR =
  /\b(?:volumes?|tempos?|intensit(?:y|ies)|load(?:s|ed|ing)?|capacit(?:y|ies)|plateau\w*|metrics?|percent\w*)\b|%/gi;

type Challenged = Digest['challenges'][number];

const askedIn = (challenge: Challenged) => Object.entries(challenge.asked);

export const mostlyHard = ({ felt }: Challenged) => felt.hard > felt.easy + felt.okay;

export const byWorkouts = (month: Digest) =>
  [...month.challenges].sort(
    (a, b) => a.workouts - b.workouts || a.startedOn.localeCompare(b.startedOn),
  );

export function trainedMost(month: Digest) {
  const most = new Map<string, Challenged>();
  for (const challenge of byWorkouts(month))
    for (const [exercise] of askedIn(challenge)) most.set(exercise, challenge);
  return most;
}

const asked = (
  exercise: string,
  was: Amounts,
  now: Amounts,
  over: (a: number, b: number) => boolean,
) =>
  over(now.set, was.set)
    ? { was: was.set, what: `${now.set} ${exercise} in one set` }
    : over(now.day, was.day)
      ? { was: was.day, what: `${now.day} ${exercise} in a day` }
      : null;

type Planned = Pick<NextRequest, 'month' | 'profile'>;

const reasonToDrop = ({ month, profile }: Planned, exercise: string, from: Challenged) =>
  month.challenges.some(
    (challenge) =>
      challenge.leftBecause === 'no_time' ||
      (exercise in challenge.asked &&
        (challenge.leftBecause === 'too_hard' ||
          challenge.leftBecause === 'hurt' ||
          mostlyHard(challenge))),
  ) || longestSeconds(sessionsUpTo(from.plan, from, from.trainedDays)) > profile.minutes * 60;

function suggestionProblems(request: Planned, suggestion: Suggestion): string[] {
  const { name } = suggestion;
  const sessions = sessionsOf(challengeOf(suggestion));
  const amounts = amountsOf(sessions);
  const most = trainedMost(request.month);
  const against = (
    challenges: Challenged[],
    over: (a: number, b: number) => boolean,
    says: (what: string, was: number, challenge: Challenged) => string,
  ) =>
    challenges.flatMap((challenge) =>
      askedIn(challenge).flatMap(([exercise, was]) => {
        const now = amounts.get(exercise);
        const breach = now && asked(exercise, was, now, over);
        return breach ? [says(breach.what, breach.was, challenge)] : [];
      }),
    );
  const longest = longestSeconds(sessions);
  return [
    ...[...amounts].flatMap(([exercise, now]) => {
      const from = most.get(exercise);
      if (!from) return [];
      const was = from.asked[exercise];
      const breach = asked(exercise, was, now, (a, b) => a > b * STEP);
      const where = `"${from.name}", where they trained it most`;
      return [
        ...(breach
          ? [`"${name}" asks ${breach.what}, more than a fifth above the ${breach.was} of ${where}`]
          : []),
        ...(now.set < was.set * FAR_BELOW &&
        now.day < was.day * FAR_BELOW &&
        !reasonToDrop(request, exercise, from)
          ? [
              `"${name}" asks ${now.set} ${exercise} in one set and ${now.day} in a day, below half the ${was.set} and ${was.day} of ${where}, and nothing in their month calls for going that low`,
            ]
          : []),
      ];
    }),
    ...against(
      request.month.challenges.filter(({ leftBecause }) => leftBecause === 'too_hard'),
      (a, b) => a >= b,
      (what, was, challenge) =>
        `"${name}" asks ${what} again, they left "${challenge.name}" as too hard at ${was}`,
    ),
    ...against(
      request.month.challenges.filter(mostlyHard),
      (a, b) => a > b,
      (what, was, challenge) =>
        `"${name}" asks ${what}, above the ${was} of "${challenge.name}", which felt mostly hard`,
    ),
    ...(longest > request.profile.minutes * 60 * MINUTES_SLACK
      ? [
          `"${name}" takes about ${Math.round(longest / 60)} minutes, not ${request.profile.minutes}`,
        ]
      : []),
  ];
}

const unclear = (texts: string[]) =>
  texts.flatMap((text) => (text.match(UNCLEAR) ?? []).map((word) => `says "${word}"`));

export const reviewTexts = (review: Review) => [
  review.summary,
  ...[...review.stronger, ...review.same, ...review.weaker].map(({ text }) => text),
  review.focus,
  review.remember,
];

export const nextTexts = (next: Next) => next.suggestions.flatMap(({ name, why }) => [name, why]);

export const reviewProblems = (review: Review) => unclear(reviewTexts(review));

export const nextProblems = (request: Planned, next: Next) => [
  ...unclear(nextTexts(next)),
  ...next.suggestions
    .filter((suggestion) => suggestionSchema.safeParse(suggestion).success)
    .flatMap((suggestion) => suggestionProblems(request, suggestion)),
];
