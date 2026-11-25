import { Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { t } from 'i18next';

const SIZES = {
  lg: { numeral: 'text-9xl', target: 'pb-2.5 text-3xl' },
  md: { numeral: 'text-8xl', target: 'pb-2 text-2xl' },
  sm: { numeral: 'text-7xl', target: 'pb-1.5 text-xl' },
};

export function RepCount({
  reps,
  target,
  unit = 'reps',
  size = 'lg',
  flash = false,
  bare = false,
}: {
  reps: number;
  target: number;
  unit?: 'reps' | 'seconds';
  size?: keyof typeof SIZES;
  flash?: boolean;
  bare?: boolean;
}) {
  const { numeral, target: denominator } = SIZES[size];
  const digits = `font-sans ${numeral} font-thin leading-numeral tracking-tighter`;
  return (
    <View
      accessible
      accessibilityLabel={
        Number.isFinite(target)
          ? t('workout:count.ofTarget', {
              reps,
              target,
              unit:
                unit === 'seconds' ? t('workout:count.unitSeconds') : t('workout:count.unitReps'),
            })
          : t(`workout:count.${unit}`, { count: reps })
      }
      className="flex-row items-end gap-1.5"
    >
      <View>
        <Text maxFontSizeMultiplier={1} className={`${digits} text-chalk`}>
          {reps}
        </Text>
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            opacity: flash ? 1 : 0,
            transitionProperty: 'opacity',
            transitionDuration: flash ? 0 : 600,
          }}
        >
          <Text maxFontSizeMultiplier={1} className={`${digits} text-accent`}>
            {reps}
          </Text>
        </Animated.View>
      </View>
      {Number.isFinite(target) && !bare && (
        <Text
          maxFontSizeMultiplier={1}
          className={`font-sans font-light text-faint ${denominator}`}
        >
          /{target}
        </Text>
      )}
    </View>
  );
}
