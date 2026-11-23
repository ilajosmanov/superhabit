import i18next from 'i18next';
import { afterEach, expect, test } from 'vite-plus/test';

import { autoName, type Draft } from './builder';
import { shownName } from './shown-name';
import { SUGGESTED_HISTORY } from './suggested';

const planOf = (name: string) => {
  const found = SUGGESTED_HISTORY.find(({ challenge }) => challenge.name === name);
  if (!found) throw new Error(`no suggestion named ${name}`);
  return found.challenge;
};

afterEach(async () => {
  await i18next.changeLanguage('en');
});

test('a copied suggested name follows the app language', async () => {
  await i18next.changeLanguage('uk');
  expect(shownName('Standing circuit', planOf('Standing circuit'))).toBe('Коло стоячи');
});

test('a name saved in another language comes back in the app language', async () => {
  await i18next.changeLanguage('en');
  expect(shownName('Коло стоячи', null)).toBe('Standing circuit');
});

test('a saved automatic name follows the app language', async () => {
  const [part] = planOf('Standing circuit').parts;
  const plan: Pick<Draft, 'parts'> = { parts: [{ ...part, steps: [part.steps[0]] }] };
  const english = autoName(plan, 'en');
  await i18next.changeLanguage('uk');
  expect(shownName(english, plan)).toBe(autoName(plan));
  expect(autoName(plan)).not.toBe(english);
});

test('an automatic name for several exercises follows the app language', async () => {
  const plan = planOf('Standing circuit');
  const english = autoName(plan, 'en');
  await i18next.changeLanguage('de');
  expect(shownName(english, plan)).toBe(autoName(plan, 'de'));
});

test('a name the person typed stays as it is', async () => {
  await i18next.changeLanguage('uk');
  expect(shownName('My morning', planOf('Standing circuit'))).toBe('My morning');
});
