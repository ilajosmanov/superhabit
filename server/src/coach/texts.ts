import type { Suggestion } from '@/coach/challenge';
import type { Next } from '@/coach/next';
import type { Review } from '@/coach/review';

const UNCLEAR =
  /\b(?:volumes?|tempos?|intensit(?:y|ies)|load(?:s|ed|ing)?|capacit(?:y|ies)|plateau\w*|metrics?|percent\w*)\b|%|[^\P{L}\p{Script=Latin}]+/giu;

export const unclear = (texts: string[]) =>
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

const MONTH_NAMES =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DATES = new RegExp(
  `\\b(?:\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${MONTH_NAMES})|(?:${MONTH_NAMES})\\.? \\d{1,2}(?:st|nd|rd|th)?|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|(?:19|20)\\d{2}|\\d{1,2}(?:st|nd|rd|th))\\b`,
  'g',
);
const CLOCK = /\b(\d+):([0-5]\d)\b/g;

const numbersIn = (text: string) =>
  (
    text
      .replace(DATES, ' ')
      .replace(CLOCK, (_, minutes: string, seconds: string) =>
        String(Number(minutes) * 60 + Number(seconds)),
      )
      .replace(/(\d),(?=\d{3})/g, '$1')
      .match(/\d+(?:\.\d+)?/g) ?? []
  ).map(Number);

export const recited = (review: Review) =>
  shownTexts(review).flatMap((text) => {
    const numbers = numbersIn(text);
    return numbers.length > 1
      ? [
          `"${text}" has ${numbers.length} numbers (${numbers.join(', ')}), at most one: keep the one that matters and say the rest in words, such as "a few more days than before"`,
        ]
      : [];
  });

export function numbersFrom(value: unknown, skip: string[] = []): number[] {
  if (typeof value === 'number') return [value];
  if (Array.isArray(value)) return value.flatMap((item) => numbersFrom(item, skip));
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    skip.includes(key) ? [] : numbersFrom(item, skip),
  );
}

export function madeUp(known: Set<number>, suggestions: Suggestion[]): string[] {
  // shortcut: a number passes when it is anywhere in what we sent, so a made-up one that happens to match (a "20" that is also their minutes) slips through, upgrade when a claim must name the exercise and amount it is about
  return suggestions.flatMap(({ name, why }) =>
    [name, why].flatMap((text) =>
      numbersIn(text)
        .filter((n) => !known.has(n))
        .map(
          (n) =>
            `"${text}" says ${n}, a number in neither their month nor the challenges: say what changes with their numbers`,
        ),
    ),
  );
}
