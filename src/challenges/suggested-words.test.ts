import { expect, test } from 'vite-plus/test';

import english from '@/i18n/locales/en/suggested.json';
import { suggestedAbout, suggestedName } from '@/i18n/suggested-words';

import { SUGGESTED_CHALLENGES, SUGGESTED_HISTORY } from './suggested';

const KEYS = new Set(Object.keys(english));

test('every suggested name, old or current, has an English key', () => {
  const missing = [...SUGGESTED_CHALLENGES, ...SUGGESTED_HISTORY]
    .map(({ challenge }) => challenge.name)
    .filter((name) => !KEYS.has(name));
  expect(missing).toEqual([]);
});

test('every suggested description has an English key that matches it', () => {
  const wrong = SUGGESTED_CHALLENGES.filter(
    ({ challenge, description }) => suggestedAbout(challenge.name, '') !== description,
  ).map(({ challenge }) => challenge.name);
  expect(wrong).toEqual([]);
});

test('a name that is not ours stays as it is', () => {
  expect(suggestedName('My morning')).toBe('My morning');
});
