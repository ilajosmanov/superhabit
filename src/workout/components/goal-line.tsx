import { Text, View } from 'react-native';
import { t } from 'i18next';

import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import type { Goal } from '@/workout/plan/plan';

export function spokenGoal(goal: Goal, exercise: ExerciseId) {
  if (goal.type === 'max') return maxText(exercise);
  return t(`workout:goal.${goal.type}`, { count: goal.n });
}

const maxText = (exercise: ExerciseId) =>
  EXERCISES[exercise].kind === 'hold'
    ? t('workout:goal.asLongAsYouCan')
    : t('workout:goal.asManyAsYouCan');

const SIZES = {
  lg: { numeral: 'text-9xl', max: 'text-6xl', unit: 'text-2xl' },
  md: { numeral: 'text-6xl', max: 'text-4xl', unit: 'text-xl' },
};

export function GoalLine({
  goal,
  exercise,
  size = 'lg',
}: {
  goal: Goal;
  exercise: ExerciseId;
  size?: keyof typeof SIZES;
}) {
  const { numeral, max, unit } = SIZES[size];
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      className={`shrink flex-row items-end ${goal.type === 'seconds' ? '' : 'flex-wrap gap-x-2.5'}`}
    >
      <Text
        maxFontSizeMultiplier={1}
        className={`font-sans leading-numeral text-chalk ${goal.type === 'max' ? `font-light tracking-tight ${max}` : `font-extralight tracking-tighter ${numeral}`}`}
      >
        {goal.type === 'max' ? t('workout:goal.max') : goal.n}
      </Text>
      <Text maxFontSizeMultiplier={1} className={`pb-1 font-sans font-light text-muted ${unit}`}>
        {goal.type === 'max'
          ? maxText(exercise)
          : goal.type === 'seconds'
            ? t('workout:goal.secondsUnit')
            : t('workout:goal.repsUnit')}
      </Text>
    </View>
  );
}
