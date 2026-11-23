import { Pressable, Text, View } from 'react-native';
import { t } from 'i18next';

import { useColors } from '@/components/colors';
import { ExerciseFigure } from '@/components/illustrations';
import { type ExerciseId } from '@/exercises/registry';
import { exerciseName } from '@/workout/exercise-words';
import { capitalise } from '@/lib/text';

export function ExerciseTile({
  exercise,
  dim = false,
  order,
  onPress,
}: {
  exercise: ExerciseId;
  dim?: boolean;
  order?: number;
  onPress: () => void;
}) {
  const colors = useColors();
  const name = capitalise(exerciseName(exercise));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={order ? t('challenges:misc.picked', { name, order }) : name}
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
