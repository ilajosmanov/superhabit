import { readdirSync, readFileSync } from 'node:fs';

import ts from 'typescript';
import { expect, test } from 'vite-plus/test';

import { EXERCISES } from '@/exercises/registry';
import english from '@/i18n/locales/en/exercises.json';

import { exerciseCount, exerciseName, exerciseWords } from './exercise-words';

const KEYS = new Set(Object.keys(english));
const ROOT = new URL('../exercises/', import.meta.url);

function sources(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? entry.name === '__fixtures__'
        ? []
        : sources(new URL(`${entry.name}/`, dir))
      : entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')
        ? [readFileSync(new URL(entry.name, dir), 'utf8')]
        : [],
  );
}

function sentences(code: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      if (/^([A-Z][a-z]|\d+ [a-z])/.test(node.text) && node.text.includes(' '))
        found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest));
  return found;
}

test('every exercise label has an English key', () => {
  const missing = Object.values(EXERCISES)
    .flatMap(({ name, place, steps, hint, how, ready }) => [
      name,
      place,
      ...steps,
      hint,
      ...how,
      ready,
    ])
    .filter((text) => !KEYS.has(text));
  expect(missing).toEqual([]);
});

test('every cue the counters can give has an English key', () => {
  const missing = sources(ROOT)
    .flatMap(sentences)
    .filter((text) => !KEYS.has(text));
  expect([...new Set(missing)]).toEqual([]);
});

test('every exercise name can be counted', () => {
  const missing = Object.values(EXERCISES)
    .flatMap(({ name }) => [`count:${name}_one`, `count:${name}_other`])
    .filter((key) => !KEYS.has(key));
  expect(missing).toEqual([]);
});

test('names and counts read from the English file', () => {
  expect(exerciseName('pushup')).toBe('push-ups');
  expect(exerciseCount('push-ups', 1)).toBe('1 push-up');
  expect(exerciseCount('push-ups', 12)).toBe('12 push-ups');
  expect(exerciseWords('plank').hint).toBe(EXERCISES.plank.hint);
});
