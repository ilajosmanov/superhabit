import { Text, TextInput, View, type TextInputProps } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { t } from 'i18next';

import { dark as colors } from '@/theme';

import { depthAt, depthText, type Gauge } from '@/lib/depth';

const pct = (x: number): `${number}%` => {
  'worklet';
  return `${x * 100}%`;
};

const AnimatedText = Animated.createAnimatedComponent(TextInput);

export function DepthGauge({
  angle,
  lowest,
  gauge,
  warn,
  lastDepth,
  track,
}: {
  angle: SharedValue<number | null>;
  lowest: SharedValue<number | null>;
  gauge: Gauge;
  warn: boolean;
  lastDepth: number | null;
  track: string;
}) {
  const height = useSharedValue(0);
  const fill = useAnimatedStyle(() => {
    const l = lowest.get();
    return {
      opacity: height.get() === 0 ? 0 : 1,
      transform: [{ translateY: ((l === null ? 0 : depthAt(l, gauge)) - 1) * height.get() }],
    };
  });
  const marker = useAnimatedStyle(() => {
    const a = angle.get();
    return {
      opacity: a === null ? 0 : 1,
      transform: [{ translateY: depthAt(a ?? gauge.up, gauge) * height.get() }],
    };
  });
  const readout = useAnimatedProps<TextInputProps & { text: string }>(() => {
    const a = angle.get();
    return { text: a === null ? '—' : depthText(a) };
  });
  const tick = pct(depthAt(gauge.down, gauge));
  const summary =
    t('workout:gauge.label', { depth: depthText(gauge.down) }) +
    (lastDepth === null ? '' : t('workout:gauge.lastRep', { depth: depthText(lastDepth) }));

  return (
    <View accessible accessibilityLabel={summary} className="w-13 items-end gap-2">
      <View
        className={`w-13 ${track}`}
        onLayout={(event) => height.set(event.nativeEvent.layout.height)}
      >
        <View className="absolute inset-y-0 right-0.5 w-2 overflow-hidden rounded-full bg-chalk/12">
          <Animated.View
            style={[
              {
                width: '100%',
                height: '100%',
                borderRadius: 4,
                backgroundColor: warn ? colors.warn : colors.accent,
              },
              fill,
            ]}
          />
        </View>
        <View className="absolute right-0 left-8.5 h-0.5 bg-chalk" style={{ top: tick }} />
        <Text
          className="absolute right-5.5 -mt-2 font-label text-xs leading-4 text-muted"
          style={{ top: tick }}
        >
          {depthText(gauge.down)}
        </Text>
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: 0,
              right: 0,
              width: 18,
              height: 4,
              marginTop: -2,
              borderRadius: 2,
              backgroundColor: colors.chalk,
            },
            marker,
          ]}
        />
      </View>
      <AnimatedText
        editable={false}
        importantForAccessibility="no"
        defaultValue="—"
        animatedProps={readout}
        style={{
          padding: 0,
          fontFamily: 'Geist Mono',
          fontSize: 13,
          letterSpacing: 0.65,
          textAlign: 'right',
          color: colors.chalk,
        }}
      />
    </View>
  );
}
