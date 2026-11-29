import { expect, test } from 'vite-plus/test';

import { dark, light, type Colors } from './theme';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test.each<[string, Colors]>([
  ['dark', dark],
  ['light', light],
])('%s: text reads at AA on the ground and on a card', (_, palette) => {
  for (const back of [palette.ground, palette.surface]) {
    for (const ink of ['chalk', 'soft', 'muted', 'subtle', 'faint', 'mark', 'warn'] as const)
      expect(contrast(palette[ink], back), `${ink} on ${back}`).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(palette.ink, palette.accent)).toBeGreaterThanOrEqual(4.5);
});

test("light: a control's outline stands 3:1 off the page (WCAG 1.4.11)", () => {
  expect(contrast(light.edge, light.ground)).toBeGreaterThanOrEqual(3);
  expect(contrast(light.edge, light.surface)).toBeGreaterThanOrEqual(3);
});
