import tailwind from '@tailwindcss/postcss';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { compile } from 'react-native-css/compiler';
import { expect, test } from 'vite-plus/test';

import { dark, light } from './theme';

const from = fileURLToPath(new URL('./global.css', import.meta.url));
const names = Object.keys(dark);
const classes = ['text-xs', ...names.map((name) => `text-${name}`)].join(' ');
const source = await readFile(from, 'utf8');
const { css } = await postcss([tailwind({ optimize: false })]).process(
  `${source}\n@source inline("${classes}");`,
  { from },
);
const variables = new Map(compile(css, { filename: from }).stylesheet().vr);

test('iOS uses larger extra-small text and Android keeps the default size', () => {
  expect(variables.get('text-xs')).toEqual([[13, [['=', 'platform', 'ios']]], [12]]);
});

test('native classes and StyleSheet use the same palettes in both color schemes', () => {
  const lightColors = new Map(Object.entries(light));
  for (const [name, color] of Object.entries(dark)) {
    expect(variables.get(`color-${name}`), name).toEqual([
      [lightColors.get(name), [['=', 'prefers-color-scheme', 'light']]],
      [color],
    ]);
  }
});
