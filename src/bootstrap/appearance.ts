import * as SystemUI from 'expo-system-ui';
import { Appearance, AppState } from 'react-native';
import { colorScheme } from 'react-native-css/native';

import { keepThemeChoice, themeChoice, type ThemeChoice } from '@/storage/theme-choice';
import { dark, light } from '@/theme';

const paintWindow = () => {
  if (AppState.currentState !== 'active') return;
  void SystemUI.setBackgroundColorAsync(
    (Appearance.getColorScheme() === 'light' ? light : dark).ground,
  );
};

const wear = (choice: ThemeChoice) => {
  Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
  colorScheme.set(Appearance.getColorScheme());
  paintWindow();
};

wear(themeChoice());
Appearance.addChangeListener(paintWindow);
AppState.addEventListener('change', paintWindow);

export function chooseTheme(choice: ThemeChoice) {
  keepThemeChoice(choice);
  wear(choice);
}
