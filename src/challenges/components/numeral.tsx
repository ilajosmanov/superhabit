import { Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { useColors } from '@/components/colors';

export function Numeral({
  n,
  labels,
  met,
}: {
  n: number | string;
  labels: readonly string[];
  met: boolean;
}) {
  const colors = useColors();
  return (
    <View
      accessible
      accessibilityLabel={`${n} ${labels.join(' ')}`.toLowerCase()}
      className="-ml-1.5 flex-row items-end justify-between overflow-hidden"
    >
      <Animated.View key={`${n} ${labels.join(' ')}`} entering={FadeInDown.duration(500)}>
        <Text
          maxFontSizeMultiplier={1}
          className="font-sans text-9xl font-extralight leading-numeral tracking-tighter"
          style={{ color: met ? colors.mark : colors.chalk }}
        >
          {n}
        </Text>
      </Animated.View>
      <View className="items-end gap-1 pb-4">
        {labels.map((label) => (
          <Text key={label} className="font-label text-xs tracking-widest text-muted">
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}
