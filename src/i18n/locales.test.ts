import { readdirSync, readFileSync } from 'node:fs';

import { expect, test } from 'vite-plus/test';

type Strings = Record<string, string>;

const ROOT = new URL('./locales/', import.meta.url);
const PLURAL = /_(zero|one|two|few|many|other)$/;

const flatten = (value: unknown, prefix = ''): Strings =>
  typeof value === 'string'
    ? { [prefix]: value }
    : Object.assign(
        {},
        ...Object.entries(value ?? {}).map(([key, inner]) =>
          flatten(inner, prefix ? `${prefix}.${key}` : key),
        ),
      );

const read = (language: string, file: string): Strings =>
  flatten(JSON.parse(readFileSync(new URL(`${language}/${file}`, ROOT), 'utf8')));

const base = (key: string) => key.replace(PLURAL, '');
const placeholders = (text: string) =>
  new Set([...text.matchAll(/\{\{\s*(\w+)/g)].map(([, n]) => n));

function problems(language: string, english: Strings, strings: Strings): string[] {
  const found: string[] = [];
  const englishBases = new Set(Object.keys(english).map(base));
  const bases = new Set(Object.keys(strings).map(base));
  const plural = new Set(
    Object.keys(english)
      .filter((key) => PLURAL.test(key))
      .map(base),
  );
  const forms = (key: string) =>
    new Intl.PluralRules(language, { type: key.endsWith('_ordinal') ? 'ordinal' : 'cardinal' })
      .resolvedOptions()
      .pluralCategories;

  for (const key of englishBases) if (!bases.has(key)) found.push(`missing ${key}`);
  for (const key of bases) if (!englishBases.has(key)) found.push(`extra ${key}`);
  for (const key of plural)
    for (const form of forms(key))
      if (bases.has(key) && !(`${key}_${form}` in strings)) found.push(`missing ${key}_${form}`);

  for (const [key, text] of Object.entries(strings)) {
    const allowed = new Set(
      Object.entries(english)
        .filter(([englishKey]) => base(englishKey) === base(key))
        .flatMap(([, englishText]) => [...placeholders(englishText)]),
    );
    for (const name of placeholders(text))
      if (!allowed.has(name)) found.push(`${key} has {{${name}}}`);
    if (!plural.has(base(key)))
      for (const name of allowed)
        if (!placeholders(text).has(name)) found.push(`${key} lacks {{${name}}}`);
  }
  return found;
}

test('the check catches missing, extra, plural and ordinal keys and wrong placeholders', () => {
  const english = {
    'rest.title': 'Rest',
    'rest.seconds_one': '{{count}} second',
    'rest.seconds_other': '{{count}} seconds',
    'set.name': 'Set {{n}}',
    'set.gone': 'Gone',
    'set.place_ordinal_one': '{{count}}st',
    'set.place_ordinal_two': '{{count}}nd',
    'set.place_ordinal_few': '{{count}}rd',
    'set.place_ordinal_other': '{{count}}th',
  };
  expect(
    problems('uk', english, {
      'rest.title': 'Відпочинок',
      'rest.seconds_one': '{{count}} секунда',
      'rest.seconds_few': '{{count}} секунди',
      'rest.seconds_other': '{{count}} секунди',
      'set.name': 'Підхід {{number}}',
      'set.extra': 'Зайве',
      'set.place_ordinal_other': '{{count}}-й',
    }),
  ).toEqual([
    'missing set.gone',
    'extra set.extra',
    'missing rest.seconds_many',
    'missing set.place_ordinal_few',
    'set.name has {{number}}',
    'set.name lacks {{n}}',
  ]);
});

const languages = readdirSync(ROOT);
const files = readdirSync(new URL('en/', ROOT));

test('every language has every English file and no others', () => {
  for (const language of languages)
    expect(readdirSync(new URL(`${language}/`, ROOT))).toEqual(files);
});

test('every language has the keys, plural forms and placeholders of English', () => {
  for (const language of languages)
    for (const file of files)
      expect(
        problems(language, read('en', file), read(language, file)),
        `${language}/${file}`,
      ).toEqual([]);
});
