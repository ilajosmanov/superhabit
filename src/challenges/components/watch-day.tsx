import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { t } from 'i18next';

import { SessionViewer } from './session-viewer';
import { SetSheet } from './set-sheet';
import { SwipeRow } from './swipe-row';
import { exerciseName } from '@/workout/exercise-words';
import { isHold } from '@/challenges/hold';
import { noVideoWords } from '@/challenges/no-video';
import type { TrackedSets } from '@/challenges/plan-view';
import { dayReel, setIndex, type Clip, type Spot } from '@/challenges/reel';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { useToday } from '@/components/today';
import { useAccount } from '@/account/account-live';
import { ExerciseFigure } from '@/components/illustrations';
import { clockAt } from '@/lib/day';
import { capitalise } from '@/lib/text';
import { useColors } from '@/components/colors';
import type { LoggedSet } from '@/workout/plan/logged-set';
import type { FlatSteps } from '@/workout/plan/plan';
import { setDetails } from '@/workout/store';

const CARD = 152;

type Step = TrackedSets['sets'][number];

export function WatchDay({
  label,
  sets,
  done,
  steps,
  kept,
  videos,
}: {
  label: string;
  sets: readonly Step[];
  done: readonly number[];
  steps: FlatSteps;
  kept: readonly LoggedSet[];
  videos: ReadonlyMap<string, readonly string[]>;
}) {
  const [watching, setWatching] = useState<{
    clips: readonly Clip[];
    start: Spot;
    sets: number;
  } | null>(null);
  const [closeUp, setCloseUp] = useState<{
    set: Step;
    kicker: string;
    kept: ReturnType<typeof setDetails>;
    onPlay?: () => void;
    noVideo?: string;
  } | null>(null);
  const today = useToday();
  const { videos: cloud } = useAccount();
  const inCloud = new Set(cloud.takes.map((take) => take.setId));
  const clips = dayReel(steps, kept, videos);
  const frameOf = ({ planStep, exercise }: LoggedSet) =>
    steps[planStep]?.exercise === exercise ? setIndex(steps, planStep) : -1;
  const keptAt = new Map<number, string[]>();
  for (const set of kept) keptAt.set(frameOf(set), [...(keptAt.get(frameOf(set)) ?? []), set.id]);
  const filmed = sets.flatMap((set, i) => (done[i] > 0 ? [{ set, got: done[i], i }] : []));
  if (filmed.length === 0) return null;
  return (
    <View className="gap-3">
      <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
      <SwipeRow itemWidth={CARD}>
        {filmed.map(({ set, got, i }) => {
          const clip = clips.findIndex((c) => c.set === i);
          const play =
            clip < 0
              ? undefined
              : () => setWatching({ clips, start: { clip, part: 0 }, sets: sets.length });
          const ids = keptAt.get(i) ?? [];
          const first = kept.find((k) => k.id === ids[0]);
          const noVideo =
            play || !first
              ? undefined
              : noVideoWords(
                  first.startedAt,
                  today,
                  ids.some((id) => inCloud.has(id)),
                );
          const open = () => {
            const rows = setDetails(ids);
            const first = rows.at(0);
            if (!first) return;
            const round = set.rounds > 1 ? t('challenges:watch.round', { round: set.round }) : '';
            const when =
              rows.length > 1
                ? t('challenges:watch.tries', { count: rows.length })
                : clockAt(first.startedAt, first.tzOffsetMin);
            setCloseUp({
              set,
              kept: rows,
              kicker: t('challenges:watch.kicker', { n: i + 1, round, when }),
              onPlay: play,
              noVideo,
            });
          };
          return (
            <Frame
              key={i}
              set={set}
              got={got}
              n={i + 1}
              onPress={ids.length > 0 ? open : undefined}
              onPlay={play}
              noVideo={noVideo}
            />
          );
        })}
      </SwipeRow>
      {closeUp && (
        <SetSheet
          exercise={closeUp.set.exercise}
          goal={closeUp.set.goal}
          kicker={closeUp.kicker}
          kept={closeUp.kept}
          noVideo={closeUp.noVideo}
          onPlay={
            closeUp.onPlay &&
            (() => {
              setCloseUp(null);
              closeUp.onPlay?.();
            })
          }
          onDismiss={() => setCloseUp(null)}
        />
      )}
      {watching && (
        <SessionViewer
          clips={watching.clips}
          sets={watching.sets}
          start={watching.start}
          onClose={() => setWatching(null)}
        />
      )}
    </View>
  );
}

function Frame({
  set,
  got,
  n,
  onPress,
  onPlay,
  noVideo,
}: {
  set: Step;
  got: number;
  n: number;
  onPress?: () => void;
  onPlay?: () => void;
  noVideo?: string;
}) {
  const colors = useColors();
  const name = exerciseName(set.exercise);
  const hold = isHold(set.exercise);
  const count = Math.floor(got);
  const amount = t(hold ? 'challenges:watch.seconds' : 'challenges:watch.reps', { count });
  const spoken = t(hold ? 'challenges:watch.spokenSeconds' : 'challenges:watch.spokenReps', {
    count,
  });
  const round = set.rounds > 1 ? t('challenges:watch.round', { round: set.round }) : '';
  return (
    <View style={{ width: CARD }}>
      <Pressable
        accessibilityRole={onPress && 'button'}
        accessibilityLabel={t(
          set.rounds > 1 ? 'challenges:watch.labelRound' : 'challenges:watch.label',
          {
            n,
            name,
            round: set.round,
            amount: spoken,
          },
        )}
        accessibilityHint={
          onPress && t(hold ? 'challenges:watch.hintHold' : 'challenges:watch.hintReps')
        }
        disabled={!onPress}
        onPress={onPress}
        className="gap-2.5"
      >
        <View className="h-48 items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface">
          <ExerciseFigure exercise={set.exercise} size={112} weight={0.9} color={colors.faint} />
          <Text className="absolute left-3 top-3 font-label text-xs tracking-widest text-muted">
            {t('challenges:watch.set', { n })}
          </Text>
          {noVideo && (
            <View className="absolute inset-x-3 bottom-3 flex-row items-center gap-1.5">
              <Icon name="videocam_off" size={14} color={colors.muted} />
              <Text className="flex-1 font-label text-xs tracking-wide text-muted">{noVideo}</Text>
            </View>
          )}
        </View>
        <View className="gap-1 px-1">
          <Text numberOfLines={1} className="font-sans text-base text-chalk">
            {capitalise(name)}
          </Text>
          <Text className="font-label text-xs tracking-widest text-muted">
            {t('challenges:watch.amount', { amount, round })}
          </Text>
        </View>
      </Pressable>
      {onPlay && (
        <View pointerEvents="box-none" className="absolute inset-x-0 top-0 h-48">
          <View style={{ position: 'absolute', right: 6, bottom: 6 }}>
            <IconButton
              icon="play_arrow"
              label={t('challenges:watch.play', { n })}
              size={18}
              fill={colors.ground}
              diameter={36}
              onPress={onPlay}
            />
          </View>
        </View>
      )}
    </View>
  );
}
