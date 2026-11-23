import { useSelector } from '@xstate/react';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { useSession } from './session-state';

import { mss } from '@/lib/duration';
import { ExerciseFigure } from '@/components/illustrations';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { exerciseName } from '@/workout/exercise-words';
import { capitalise } from '@/lib/text';
import { dark as colors } from '@/theme';
import { heldSeconds, type SessionLayout } from '@/workout/session/session-view';

import { Clock, CloseButton, Frame, GLASS, SecondaryButton, SetLine } from './controls';
import { spokenGoal } from './goal-line';
import { BarClock, RingClock } from './time-left';

const CLOCK_EM = 2.1;

export function RestView({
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
  const [area, setArea] = useState({ width: 0, height: 0 });
  const heldS = useSelector(useSession(), heldSeconds);
  const { restS, restLeftS, nextExercise, nextGoal } = view;
  if (!nextExercise || !nextGoal) return null;
  const timed = restS !== null && restLeftS !== null;
  const amount =
    view.unit === 'seconds' ? t('workout:rest.heldShort', { count: heldS }) : view.reps;
  const barWidth = area.width - 56;
  const ring = Math.min(area.width, 340, area.height - 48);
  const size = landscape
    ? Math.min(200, barWidth / CLOCK_EM)
    : Math.min(128, (ring - 48) / CLOCK_EM);
  const left = timed && (
    <Text
      maxFontSizeMultiplier={1}
      className="font-sans font-extralight tracking-tighter text-chalk"
      style={{ fontSize: size, lineHeight: size, fontVariant: ['tabular-nums'] }}
    >
      {mss(restLeftS)}
    </Text>
  );
  return (
    <>
      <View className={`absolute inset-0 ${landscape ? 'bg-ground/85' : 'bg-ground/50'}`} />
      <Frame landscape={landscape}>
        <View className="flex-1">
          <View className="flex-row items-center gap-2 self-start">
            <CloseButton onPress={onEnd} label={t('workout:endWorkout')} />
            <Clock recording={false} waiting={false} />
          </View>
          <View
            accessible
            accessibilityRole="timer"
            accessibilityLabel={
              timed ? t('workout:rest.left', { count: restLeftS }) : t('workout:rest.title')
            }
            className={`flex-1 justify-center gap-3.5 ${landscape ? 'px-7' : 'items-center'}`}
            onLayout={(e) => setArea(e.nativeEvent.layout)}
          >
            <View className={`flex-row items-center gap-2 ${landscape ? '' : 'self-center'}`}>
              <Icon name="check" size={16} color={colors.accent} />
              <Text
                numberOfLines={1}
                className="shrink font-label text-sm font-medium tracking-widest text-soft"
              >
                {t('workout:rest.done', { amount, exercise: view.name.toUpperCase() })}
              </Text>
            </View>
            {area.width > 0 &&
              (!timed ? (
                <Text
                  maxFontSizeMultiplier={1}
                  className="font-sans text-9xl font-extralight leading-numeral tracking-tighter text-chalk"
                >
                  {t('workout:rest.title')}
                </Text>
              ) : landscape ? (
                <>
                  {left}
                  <BarClock key={view.set} width={barWidth} totalS={restS} leftS={restLeftS} />
                </>
              ) : (
                <RingClock key={view.set} size={ring} totalS={restS} leftS={restLeftS}>
                  {left}
                </RingClock>
              ))}
          </View>
        </View>
        <View className={`gap-3.5 rounded-3xl p-5 ${GLASS} ${landscape ? 'w-74' : ''}`}>
          <View className="flex-row items-center gap-3">
            <ExerciseFigure exercise={nextExercise} size={48} weight={1.8} />
            <View className="flex-1">
              <SetLine at={view.set} sets={view.sets} label={t('workout:next')} />
            </View>
          </View>
          <Text
            maxFontSizeMultiplier={1}
            className={`font-sans font-light tracking-tight text-chalk ${landscape ? 'text-4xl' : 'text-5xl'}`}
          >
            {capitalise(exerciseName(nextExercise))}
          </Text>
          <Text maxFontSizeMultiplier={1.3} className="font-sans text-xl font-light text-soft">
            {spokenGoal(nextGoal, nextExercise)} ·{' '}
            {view.samePlacement ? t('workout:rest.sameSpot') : t('workout:rest.movePhone')}
          </Text>
          {timed ? (
            <SecondaryButton
              onPress={onContinue}
              label={t('workout:rest.skip')}
              className="mt-auto h-12"
            />
          ) : (
            <PrimaryButton
              onPress={onContinue}
              label={t('workout:continue')}
              className="mt-auto h-15"
            />
          )}
        </View>
      </Frame>
    </>
  );
}
