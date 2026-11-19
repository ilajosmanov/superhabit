import Storage from 'expo-sqlite/kv-store';

const KEY = 'theme';

export const THEME_CHOICES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

export function themeChoice(): ThemeChoice {
  const kept = Storage.getItemSync(KEY);
  return THEME_CHOICES.find((choice) => choice === kept) ?? 'system';
}

export const keepThemeChoice = (choice: ThemeChoice) => Storage.setItemSync(KEY, choice);
