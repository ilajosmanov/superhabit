export const dark = {
  ground: '#0d0e0b',
  surface: '#181914',
  line: '#2e3028',
  edge: '#3a3c33',
  chalk: '#f2f0e8',
  soft: '#c9c8bc',
  muted: '#a3a396',
  subtle: '#8c8d80',
  faint: '#818277',
  accent: '#f2b544',
  mark: '#f2b544',
  ink: '#0d0e0b',
  warn: '#ff6a55',
  gold: '#ddb33c',
  silver: '#b4b6b0',
  bronze: '#c07a55',
} as const;

export type Colors = Record<keyof typeof dark, string>;

export const light: Colors = {
  ground: '#f2f0e8',
  surface: '#fbfaf6',
  line: '#d9d6c9',
  edge: '#85867a',
  chalk: '#0d0e0b',
  soft: '#3a3c33',
  muted: '#55564b',
  subtle: '#5f6055',
  faint: '#6c6d62',
  accent: '#f2b544',
  mark: '#8a5700',
  ink: '#0d0e0b',
  warn: '#b3261e',
  gold: '#c29a22',
  silver: '#94968f',
  bronze: '#a55f3c',
};

export const lit = {
  backgroundImage:
    'linear-gradient(180deg, rgba(255,255,255,0.2) 0%, transparent 55%, rgba(0,0,0,0.08) 100%)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -2px 0 rgba(0,0,0,0.14)',
} as const;

export const COMPOSE_LABEL = { fontFamily: 'Geist', fontWeight: '500', fontSize: 15 } as const;

export const BUTTON_ICON_GAP = 8;
