import { createContext, useContext, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import Animated, { Keyframe, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { lit } from '@/theme';

import { useColors } from './colors';
import { Icon } from './icon';

const Notice = createContext<((message: string) => void) | null>(null);

const FADE = 220;
const HOLD = 3000;
const IN = Math.round((FADE / (2 * FADE + HOLD)) * 100);
const OUT = 100 - IN;

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null);
  const show = (message: string) => {
    AccessibilityInfo.announceForAccessibility(message);
    setToast((shown) => ({ message, id: (shown?.id ?? 0) + 1 }));
  };
  return (
    <Notice value={show}>
      {children}
      {toast && (
        <Toast
          key={toast.id}
          message={toast.message}
          onGone={() => setToast((shown) => (shown?.id === toast.id ? null : shown))}
        />
      )}
    </Notice>
  );
}

function Toast({ message, onGone }: { message: string; onGone: () => void }) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const rise = useReducedMotion() ? 0 : 12;
  const life = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: rise }] },
    [IN]: { opacity: 1, transform: [{ translateY: 0 }] },
    [OUT]: { opacity: 1, transform: [{ translateY: 0 }] },
    100: { opacity: 0, transform: [{ translateY: 0 }] },
  })
    .duration(2 * FADE + HOLD)
    .reduceMotion(ReduceMotion.Never)
    .withCallback((finished) => {
      'worklet';
      if (finished) scheduleOnRN(onGone);
    });
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      className="absolute inset-x-0 items-center"
      style={{ bottom: bottom + 92 }}
    >
      <Animated.View
        entering={life}
        className="h-13 flex-row items-center gap-3 rounded-full bg-surface pl-2 pr-5"
        style={{
          boxShadow: `inset 0 0 0 1px ${colors.chalk}14, 0 12px 32px ${colors.ink}40, 0 2px 6px ${colors.ink}1f`,
        }}
      >
        <View className="h-9 w-9 items-center justify-center rounded-full bg-accent" style={lit}>
          <Icon name="check" size={22} color={colors.ink} />
        </View>
        <Text className="font-sans text-base font-medium tracking-tight text-chalk">{message}</Text>
      </Animated.View>
    </View>
  );
}

export const useSnackbar = () => useContext(Notice);
