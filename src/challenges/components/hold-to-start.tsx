import { Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { t } from 'i18next';

import { lit } from '@/theme';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';

const HOLD_MS = 700;

export function HoldToStart({ onStart, again = false }: { onStart: () => void; again?: boolean }) {
  const colors = useColors();
  const progress = useSharedValue(0);
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.get() }] }));
  const start = () => {
    haptic('confirm');
    onStart();
  };

  return (
    <View className="overflow-hidden rounded-full">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={again ? t('challenges:misc.goAgain') : t('challenges:misc.start')}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={start}
        delayLongPress={HOLD_MS}
        onLongPress={start}
        onPressIn={() => {
          progress.set(withTiming(1, { duration: HOLD_MS, easing: Easing.linear }));
        }}
        onPressOut={() => {
          progress.set(withTiming(0, { duration: 200 }));
        }}
        className="h-15 items-center justify-center bg-accent"
        style={lit}
      >
        <Animated.View
          style={[
            {
              position: 'absolute',
              inset: 0,
              backgroundColor: colors.ink,
              opacity: 0.16,
              transformOrigin: 'left',
            },
            fill,
          ]}
        />
        <Text className="font-sans text-lg font-semibold tracking-tight text-ink">
          {again ? t('challenges:misc.holdAgain') : t('challenges:misc.holdStart')}
        </Text>
      </Pressable>
    </View>
  );
}
