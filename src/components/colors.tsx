import { useNativeVariable, VariableContextProvider } from 'react-native-css/native';
import type { ReactNode } from 'react';

import { dark, light, type Colors } from '@/theme';

const DARK_VARIABLES = Object.fromEntries(
  Object.entries(dark).map(([name, hex]) => [`--color-${name}`, hex]),
);

export function useColors(): Colors {
  return useNativeVariable('--color-ground') === light.ground ? light : dark;
}

export function Night({ children }: { children: ReactNode }) {
  return <VariableContextProvider value={DARK_VARIABLES}>{children}</VariableContextProvider>;
}
