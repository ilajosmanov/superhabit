import type { ComponentProps } from 'react';
import { Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { ExerciseFigure, ExerciseMotion } from './illustrations';

export function Waiting({
  exercise,
  text,
  compact = false,
}: {
  exercise: ComponentProps<typeof ExerciseMotion>['exercise'];
  text: string;
  compact?: boolean;
}) {
  const Figure = useReducedMotion() ? ExerciseFigure : ExerciseMotion;
  if (compact)
    return (
      <View className="h-14 flex-row items-center gap-4">
        <Figure exercise={exercise} size={48} weight={0.9} />
        <Text className="flex-1 font-sans text-base leading-normal text-soft">{text}</Text>
      </View>
    );
  return (
    <View className="flex-1 items-center justify-center gap-6 bg-ground px-6">
      <Figure exercise={exercise} size={160} weight={0.9} />
      <Text className="text-center font-sans text-base leading-normal text-soft">{text}</Text>
    </View>
  );
}
