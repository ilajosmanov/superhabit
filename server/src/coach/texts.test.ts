import { describe, expect, it } from 'vite-plus/test';

import { line, little, review, rounds } from './__fixtures__/plans';
import { recited, reviewProblems } from './texts';

describe('reviewProblems', () => {
  it('refuses gym and data words in any form, in every text the person reads', () => {
    expect(reviewProblems(review)).toEqual([]);
    expect(
      reviewProblems({
        ...review,
        summary: 'Your volumes plateaued, so the metrics show 10% more intensities and loads.',
        shape: 'Same load.',
        same: [line('squat', 'A percentage of your tempos.')],
        focus: 'Capacity',
        remember: 'Plateaus bother them.',
      }),
    ).toEqual([
      'says "volumes"',
      'says "plateaued"',
      'says "metrics"',
      'says "%"',
      'says "intensities"',
      'says "loads"',
      'says "load"',
      'says "percentage"',
      'says "tempos"',
      'says "Capacity"',
      'says "Plateaus"',
    ]);
  });
});

describe('recited', () => {
  it('asks a text under a chart for one number at most, a date or a year not counted, and leaves the note alone', () => {
    expect(
      recited({
        ...review,
        summary: 'You trained on 17 days, up from 13.',
        shape: 'Since November 3 and through 2026, push-ups reach 19.',
        same: [line('squat', 'You did 25 in every set.')],
        remember: 'Tested 14, then 19.',
      }),
    ).toEqual([
      '"You trained on 17 days, up from 13." has 2 numbers (17, 13), at most one: keep the one that matters and say the rest in words, such as "a few more days than before"',
      '"Your test went from 14 to 19 push-ups." has 2 numbers (14, 19), at most one: keep the one that matters and say the rest in words, such as "a few more days than before"',
      '"Your test went from 60 to 85 seconds." has 2 numbers (60, 85), at most one: keep the one that matters and say the rest in words, such as "a few more days than before"',
      '"8 of your 12 lunge sets stopped short." has 2 numbers (8, 12), at most one: keep the one that matters and say the rest in words, such as "a few more days than before"',
    ]);
  });
});

describe('recited on a time or a date', () => {
  it('counts a time on the clock or a date with a slash as one number, and two of them as two', () => {
    const under = (summary: string) => recited({ ...review, stronger: [], weaker: [], summary });
    expect(under('Your longest plank was 1:20.')).toEqual([]);
    expect(under('Training resumed on 11/23.')).toEqual([]);
    expect(under('Your plank went from 1:20 to 1:45.')).toEqual([
      '"Your plank went from 1:20 to 1:45." has 2 numbers (80, 105), at most one: keep the one that matters and say the rest in words, such as "a few more days than before"',
    ]);
  });
});

describe('reviewProblems on a word in another script', () => {
  it('refuses a text where the model slipped in a word that is not written in Latin letters', () => {
    expect(
      reviewProblems({
        ...review,
        summary: 'You trained 21 days, 비교 all on weekdays.',
        same: [line('squat', 'Naïve café squats, 25 in every set.')],
        focus: 'Legs 空',
      }),
    ).toEqual(['says "비교"', 'says "空"']);
  });
});

describe('numbers in a why', () => {
  const basics = rounds('Basics', 3, [
    { exercise: 'squat', amount: 25, test: true },
    { exercise: 'pushup', amount: 12, test: true },
  ]);
  const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]);
  const bridges = rounds('Bridges', 2, [{ exercise: 'glute-bridge', amount: 10 }], 30);
  const invented = (why: string) =>
    little({ ...basics, why }, plank, bridges).filter((problem) =>
      problem.includes('a number in neither'),
    );

  it('lets a why say the limits they were told, a date or a year, and still refuses a sum it worked out', () => {
    expect(invented('Push-ups stay at 12, under your 43 a day.')).toEqual([]);
    expect(invented('Push-ups grow again after your test on November 20.')).toEqual([]);
    expect(invented('Your first plan of 2026.')).toEqual([]);
    expect(invented('Push-ups at 12, about 6 more than now.')).toEqual([
      '"Push-ups at 12, about 6 more than now." says 6, a number in neither their month nor the challenges: say what changes with their numbers',
    ]);
  });
});
