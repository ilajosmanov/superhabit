import { expect, test } from 'vite-plus/test';

import { pickLanguage } from './languages';

const SUPPORTED = ['en', 'de', 'pt', 'uk'] as const;
const phone = (...codes: (string | null)[]) => codes.map((languageCode) => ({ languageCode }));

test('a language chosen in the app wins over the phone', () => {
  expect(pickLanguage(SUPPORTED, 'uk', phone('de'))).toBe('uk');
});

test('the first phone language the app has is used, skipping the ones it lacks', () => {
  expect(pickLanguage(SUPPORTED, null, phone('ru', null, 'pt', 'de'))).toBe('pt');
});

test('a choice the app no longer has falls back to the phone', () => {
  expect(pickLanguage(SUPPORTED, 'it', phone('DE'))).toBe('de');
});

test('English when nothing matches', () => {
  expect(pickLanguage(SUPPORTED, null, phone('ja', 'ko'))).toBe('en');
  expect(pickLanguage(SUPPORTED, null, [])).toBe('en');
});
