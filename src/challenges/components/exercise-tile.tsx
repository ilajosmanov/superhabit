import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { ExerciseFigure } from '@/components/illustrations';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { capitalise } from '@/lib/text';

/** An exercise to pick: its figure over its name, a third of the row (the builder's sheets, a new challenge). */
export function ExerciseTile({
  exercise,
  dim = false,
  order,
  onPress,
}: {
  exercise: ExerciseId;
  /** Drawn softer: it moves the phone. */
  dim?: boolean;
  /** Picked, as the nth of several: outlined amber with its number. */
  order?: number;
  onPress: () => void;
}) {
  const colors = useColors();
  const name = capitalise(EXERCISES[exercise].name);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={order ? `${name}, picked ${order}` : name}
      accessibilityState={order === undefined ? undefined : { selected: order > 0 }}
      onPress={onPress}
      android_ripple={{ color: colors.line }}
      className="h-[88px] items-center justify-center gap-1.5 rounded-2xl border"
      style={{ width: '31.5%', borderColor: order ? colors.mark : colors.line }}
    >
      {!!order && (
        <View
          className="absolute right-2 top-2 size-5 items-center justify-center rounded-full"
          style={{ backgroundColor: colors.mark }}
        >
          <Text className="font-label text-[11px]" style={{ color: colors.ground }}>
            {order}
          </Text>
        </View>
      )}
      <ExerciseFigure exercise={exercise} size={32} color={dim ? colors.soft : colors.chalk} />
      <Text className="font-sans text-[13px] text-soft">{name}</Text>
    </Pressable>
  );
}
