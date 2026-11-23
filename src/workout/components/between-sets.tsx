import { useSelector } from '@xstate/react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { useSession } from './session-state';

import { Icon } from '@/components/icon';
import { PhoneSetup } from './phone-setup';
import { dark as colors } from '@/theme';
import { heldSeconds, type SessionLayout } from '@/workout/session/session-view';

import { Clock, CloseButton, Frame, GLASS } from './controls';
import { PrimaryButton } from '@/components/primary-button';
import { RepCount } from './rep-count';

export function BetweenSets({
  view,
  landscape,
  onContinue,
  onEnd,
}: {
  view: SessionLayout;
  landscape: boolean;
  onContinue: () => void;
  onEnd: () => void;
}) {
  const heldS = useSelector(useSession(), heldSeconds);
  const { next, unit } = view;
  if (!next) return null;
  const amount = unit === 'seconds' ? heldS : view.reps;
  const target = unit === 'seconds' ? view.goalS : view.target;
  const close = <CloseButton onPress={onEnd} label={t('workout:endWorkout')} />;
  const clock = <Clock recording={view.recording} waiting={false} lowSpace={view.lowSpace} />;
  return (
    <>
      <View className="absolute inset-0 bg-ground/70" />
      <Frame landscape={landscape}>
        <View className={`gap-5 ${landscape ? 'flex-1' : ''}`}>
          {landscape ? (
            <View className="flex-row items-center gap-2 self-start">
              {close}
              {clock}
            </View>
          ) : (
            <View className="flex-row items-center justify-between">
              {close}
              {clock}
              <View className="size-11" />
            </View>
          )}
          <View
            accessible
            accessibilityLabel={t('workout:betweenSets.label', {
              exercise: view.name,
              set: view.set,
              sets: view.sets,
              amount: t(`workout:count.${unit}`, { count: amount }),
            })}
            className="gap-2.5 pt-3"
          >
            <View className="flex-row items-center gap-2">
              <Icon name="check" size={16} color={colors.accent} />
              <Text className="font-label text-xs font-medium tracking-widest text-soft">
                {t('workout:betweenSets.title', {
                  exercise: view.name.toUpperCase(),
                  set: view.set,
                  sets: view.sets,
                })}
              </Text>
            </View>
            <View importantForAccessibility="no-hide-descendants">
              <RepCount reps={amount} target={target} unit={unit} />
            </View>
            <View className="h-2 rounded-sm bg-accent" />
          </View>
        </View>

        <View
          className={`gap-4 rounded-4xl p-5 ${GLASS} ${landscape ? 'w-96 self-end' : 'mt-auto'}`}
        >
          <View className="gap-1.5">
            <Text className="font-label text-xs font-medium tracking-widest text-muted">
              {t('workout:betweenSets.next')}
              {view.nextGoal?.type === 'reps'
                ? t('workout:goal.repsShort', { count: view.nextGoal.n })
                : view.nextGoal?.type === 'seconds'
                  ? t('workout:goal.secondsShort', { count: view.nextGoal.n })
                  : t('workout:goal.maxShort')}
              {next.name.toUpperCase()}
            </Text>
            {!view.samePlacement && <PhoneSetup exercise={next} />}
          </View>
          <PrimaryButton onPress={onContinue} label={t('workout:continue')} />
          {!view.samePlacement && (
            <Text className="text-center font-sans text-sm text-muted">{next.hint}</Text>
          )}
        </View>
      </Frame>
    </>
  );
}
