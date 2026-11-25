import { Text, View } from 'react-native';
import { t } from 'i18next';

import { exerciseWords } from '@/workout/exercise-words';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { EXERCISES, type BodyPart } from '@/exercises/registry';
import { capitalise } from '@/lib/text';
import { dark as colors } from '@/theme';

import { Chip } from './controls';
import { GoalLine, spokenGoal } from './goal-line';
import { Header, type PlatterProps } from './platter-header';

export const partLabel = (part: BodyPart) => t(`workout:position.${part}`);

export function PositionCheck(props: PlatterProps) {
  const { view, landscape, onFlipCamera, onToggleSkeleton } = props;
  const { parts } = EXERCISES[view.exercise];
  const { ready, hint } = exerciseWords(view.exercise);
  return (
    <>
      <Header {...props}>
        <Chip
          icon="cameraswitch"
          label={t('workout:position.switchCamera')}
          onPress={onFlipCamera}
        />
        <Chip
          icon="accessibility_new"
          label={t('workout:position.skeleton')}
          checked={view.skeleton}
          onPress={onToggleSkeleton}
        />
      </Header>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={t('workout:position.label', {
          exercise: capitalise(view.name),
          goal: spokenGoal(view.goal, view.exercise),
          ready,
        })}
        className="gap-1"
      >
        <View className="flex-row items-end gap-3">
          <ExerciseFigure exercise={view.exercise} size={56} weight={1.6} />
          <GoalLine goal={view.goal} exercise={view.exercise} size="md" />
        </View>
        <Text
          maxFontSizeMultiplier={1}
          className="font-sans text-3xl font-light tracking-tight text-chalk"
        >
          {capitalise(view.name)}
        </Text>
      </View>
      <View className="gap-2">
        {parts.map((part) => {
          const out = view.missing.includes(part);
          return (
            <View
              key={part}
              accessible
              accessibilityLabel={t(out ? 'workout:position.partOut' : 'workout:position.partIn', {
                part: partLabel(part),
              })}
              className="flex-row items-center gap-2.5"
            >
              <Icon
                name={out ? 'close' : 'check'}
                size={18}
                color={out ? colors.warn : colors.accent}
              />
              <Text className={`font-sans text-base ${out ? 'text-warn' : 'text-chalk'}`}>
                {partLabel(part)}
                {out && t('workout:position.outSuffix')}
              </Text>
            </View>
          );
        })}
      </View>
      <Text className={`font-sans text-sm leading-snug text-soft ${landscape ? 'mt-auto' : ''}`}>
        {hint}
      </Text>
    </>
  );
}
