import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from 'i18next';

import { Numeral } from './numeral';
import { OVER_VIDEO } from './reel-player';
import { SessionLoop } from './session-reel';
import { WorkoutFeedback } from './workout-feedback';
import { numeralLabels } from '@/challenges/plan-view';

import { SessionPlan } from './session-plan';
import { isHold } from '@/challenges/hold';
import { planView } from '@/challenges/plan-view';
import { dayWord, type RunView } from '@/challenges/run-view';
import { reelOf, type Clip } from '@/challenges/reel';
import { mss } from '@/lib/duration';
import { ExerciseFigure } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { type ExerciseId } from '@/exercises/registry';
import { exerciseName } from '@/workout/exercise-words';
import { Night, useColors } from '@/components/colors';
import { expand, sessionOn, type Challenge } from '@/workout/plan/plan';
import { setAmounts, shareDone } from '@/workout/plan/results';
import type { SessionView } from '@/workout/session/session-view';

const HERO = 0.59;

export function ChallengeDone({
  view,
  challenge,
  day,
  run,
  onClose,
}: {
  view: SessionView;
  challenge: Challenge;
  day: number;
  run: RunView | null;
  onClose: () => void;
}) {
  const { top, bottom, left, right } = useSafeAreaInsets();
  const session = planView(challenge, day);
  const steps = expand(sessionOn(challenge, day));
  const done = setAmounts(steps, view.results);
  const onlyHolds = view.results.length > 0 && view.results.every((set) => isHold(set.exercise));
  const numeral = session.single
    ? {
        n: Math.floor(done[0]),
        labels: numeralLabels(session.single, done[0], challenge.days, !!challenge.schedule),
      }
    : onlyHolds
      ? {
          n: Math.floor(view.results.reduce((n, set) => n + set.heldMs, 0) / 1000),
          labels: [t('challenges:done.seconds'), t('challenges:done.held')],
        }
      : {
          n: view.results.reduce((n, set) => n + set.reps, 0),
          labels: [t('challenges:done.clean'), t('challenges:done.reps')],
        };
  const share = shareDone(steps, view.results);
  const dayLabels = run
    ? [t('challenges:done.dayOf', { day: run.day, days: run.days }), dayWord(run, run.day - 1)]
    : [t('challenges:done.oneGo')];

  return (
    <View
      className="absolute inset-0 bg-ground"
      style={{ paddingBottom: bottom + 16, paddingLeft: left, paddingRight: right }}
    >
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        <Hero
          view={view}
          name={challenge.name}
          figure={session.exercises[0]}
          numeral={{ ...numeral, met: share >= 1 }}
          top={top}
        />
        <View className="gap-7 px-6 pt-5 pb-4">
          <Text className="font-label text-xs tracking-widest text-muted">
            {dayLabels.join(' · ')}
          </Text>
          <Numbers view={view} onlyHolds={onlyHolds} />
          {!session.single && (
            <SessionPlan plan={session} days={challenge.days} day={{ done, next: -1 }} />
          )}
        </View>
      </ScrollView>

      <View className="flex-row items-center gap-3 px-6 pt-3">
        <WorkoutFeedback
          initiallyOpen={view.askFeedback}
          reps={!session.exercises.every(isHold)}
          holds={session.exercises.some(isHold)}
          details={{
            challenge: challenge.name,
            exercises: session.exercises.join(', '),
            finished: view.reachedEnd ? 'yes' : 'ended early',
          }}
        />
        <View className="flex-1">
          <PrimaryButton onPress={onClose} label={t('challenges:done.done')} />
        </View>
      </View>
    </View>
  );
}

function Hero({
  view,
  name,
  figure,
  numeral,
  top,
}: {
  view: SessionView;
  name: string;
  figure: ExerciseId;
  numeral: { n: number; labels: readonly string[]; met: boolean };
  top: number;
}) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  const clips = view.final ? reelOf(view.results) : [];
  const names = (playing: Clip | null) => (
    <View
      pointerEvents="none"
      className="absolute right-20 left-6 gap-1.5"
      style={{ top: top + 20 }}
    >
      <Text numberOfLines={1} className="font-label text-xs font-medium tracking-widest text-chalk">
        {name.toUpperCase()}
      </Text>
      {playing && (
        <Text numberOfLines={1} className="font-label text-xs tracking-widest text-soft uppercase">
          {t('challenges:done.playing', {
            set: playing.set + 1,
            sets: view.sets,
            name: exerciseName(playing.result.exercise),
          })}
        </Text>
      )}
    </View>
  );
  const over = (playing: Clip) => (
    <>
      <View
        pointerEvents="none"
        className="absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(180deg, ${OVER_VIDEO} 0%, transparent 22%, transparent 45%, ${colors.ground} 100%)`,
        }}
      />
      <Night>{names(playing)}</Night>
    </>
  );
  return (
    <View style={{ height: height * HERO }}>
      {clips.length > 0 ? (
        <SessionLoop
          clips={clips}
          sets={view.sets}
          expand={{ top: top + 8, right: 12 }}
          className="absolute inset-0"
        >
          {over}
        </SessionLoop>
      ) : (
        <View className="absolute inset-0 items-center justify-center">
          <ExerciseFigure exercise={figure} size={220} weight={0.6} color={colors.edge} />
          {names(null)}
        </View>
      )}
      <View pointerEvents="none" className="absolute inset-x-6 bottom-0">
        <Numeral {...numeral} />
      </View>
    </View>
  );
}

function Numbers({ view, onlyHolds }: { view: SessionView; onlyHolds: boolean }) {
  const colors = useColors();
  const misses = view.results
    .filter((set) => onlyHolds || !isHold(set.exercise))
    .reduce((n, set) => n + set.noReps, 0);
  const numbers = [
    { n: mss(view.elapsedS), label: t('challenges:done.time') },
    {
      n: String(misses),
      label: t(onlyHolds ? 'challenges:done.breaks' : 'challenges:done.noReps'),
      warn: misses > 0,
    },
  ];
  return (
    <View className="flex-row gap-3">
      {numbers.map(({ n, label, warn }) => (
        <View key={label} className="flex-1 gap-2">
          <Text
            className="font-sans text-4xl font-extralight tracking-tight"
            style={{ color: warn ? colors.warn : colors.chalk }}
          >
            {n}
          </Text>
          <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
        </View>
      ))}
    </View>
  );
}
