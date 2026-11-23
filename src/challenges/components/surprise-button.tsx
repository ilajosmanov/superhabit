import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { t } from 'i18next';

import { IconButton } from '@/components/icon-button';
import { DieFigure } from '@/components/illustrations';

const DIE = 28;

export function SurpriseButton({ onPress, edge }: { onPress: () => void; edge?: boolean }) {
  const turn = useSharedValue(0);
  const rolling = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return (
    <IconButton
      label={t('challenges:misc.randomButton')}
      onPress={() => {
        turn.set(
          withTiming(turn.get() + 360, {
            duration: 600,
            easing: Easing.inOut(Easing.ease),
          }),
        );
        onPress();
      }}
      edge={edge}
      figure={
        <View style={{ width: DIE, height: DIE }}>
          <Animated.View style={rolling}>
            <DieFigure size={DIE} weight={1.7} />
          </Animated.View>
        </View>
      }
    />
  );
}
