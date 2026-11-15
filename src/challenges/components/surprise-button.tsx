import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { IconButton } from '@/components/icon-button';
import { DieFigure } from '@/components/illustrations';

/**
 * The surprise card's die as an icon button that opens a random set (`onPress`: a `useSurprise` pick).
 * Each press rolls the die one quick turn (0.6 s): a full turn of the cube lands on the same outline, so
 * it reads as a tumble. Only the die turns, around its centre. Reanimated skips the turn when the phone
 * asks for less motion.
 * The turning view sits in a still box of the die's size: on iOS the SwiftUI host sizes itself to its RN
 * child's frame, and a rotated view's frame is its bounding box, so turning the child itself made the host
 * grow and shrink mid-turn and the die swung off its centre.
 */
const DIE = 28;

export function SurpriseButton({ onPress, edge }: { onPress: () => void; edge?: boolean }) {
  const turn = useSharedValue(0);
  const rolling = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return (
    <IconButton
      label="Do a random set"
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
            {/* About the 1.5px line of the symbols at this size. */}
            <DieFigure size={DIE} weight={1.7} />
          </Animated.View>
        </View>
      }
    />
  );
}
