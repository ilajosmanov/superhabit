import { useState } from 'react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { ExerciseRow } from './exercise-row';
import { SessionViewer } from './session-viewer';
import type { LogRow } from '@/challenges/library-view';
import { noVideoWords } from '@/challenges/no-video';
import { dayReel, type Clip } from '@/challenges/reel';
import { mss } from '@/lib/duration';
import { SadFigure } from '@/components/illustrations';
import { useColors } from '@/components/colors';
import { useToday } from '@/components/today';
import { useAccount } from '@/account/account-live';
import { clockAt } from '@/lib/day';

export function DayLog({
  label,
  rows,
  empty,
  videos,
}: {
  label: string;
  rows: readonly LogRow[];
  videos: ReadonlyMap<string, readonly string[]>;
  empty: string | readonly string[];
}) {
  const colors = useColors();
  const today = useToday();
  const { videos: cloud } = useAccount();
  const inCloud = new Set(cloud.takes.map((take) => take.setId));
  const [watching, setWatching] = useState<{ clips: Clip[]; sets: number } | null>(null);
  const [pick] = useState(Math.random);
  const words = typeof empty === 'string' ? empty : empty[Math.floor(pick * empty.length)];
  return (
    <View className="gap-3">
      <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
      {rows.length === 0 && (
        <View className="items-center gap-3 py-6">
          <SadFigure size={88} weight={1} color={colors.muted} />
          <Text className="text-center font-sans text-base leading-normal text-soft">{words}</Text>
        </View>
      )}
      <View className="gap-2.5">
        {rows.map((row) => {
          const { steps } = row;
          const clips = steps ? dayReel(steps, row.sets, videos) : [];
          const sets = steps?.filter((step) => step.exercise !== 'rest').length ?? 0;
          const play = () => setWatching({ clips, sets });
          return clips.length > 0 ? (
            <Row key={row.workoutId} row={row} onPress={play} />
          ) : (
            <Row
              key={row.workoutId}
              row={row}
              noVideo={noVideoWords(
                row.startedAt,
                today,
                row.sets.some((set) => inCloud.has(set.id)),
              )}
            />
          );
        })}
      </View>
      {watching && (
        <SessionViewer
          clips={watching.clips}
          sets={watching.sets}
          start={{ clip: 0, part: 0 }}
          onClose={() => setWatching(null)}
        />
      )}
    </View>
  );
}

function Row({ row, onPress, noVideo }: { row: LogRow; onPress?: () => void; noVideo?: string }) {
  const time = clockAt(row.startedAt, row.tzOffsetMin);
  const when = row.free
    ? t('challenges:log.oneGo', { time })
    : row.runDay
      ? t('challenges:log.dayOf', { time, day: row.runDay.number, days: row.runDay.of })
      : time;
  const note = noVideo ? t('challenges:log.noVideo', { when, noVideo }) : when;
  const amount = row.held ? mss(Math.floor(row.heldMs / 1000)) : String(row.reps);
  const unit = t(row.held ? 'challenges:log.held' : 'challenges:log.reps');
  return (
    <ExerciseRow
      accessibilityRole={onPress && 'button'}
      accessibilityLabel={t('challenges:log.label', {
        name: row.name,
        note: note.toLocaleLowerCase(),
        amount,
        unit: t(row.held ? 'challenges:log.spokenHeld' : 'challenges:log.spokenReps'),
      })}
      accessibilityHint={onPress && t('challenges:log.plays')}
      disabled={!onPress}
      onPress={onPress}
      name={row.name}
      line={note}
      icon={onPress ? 'play_arrow' : 'videocam_off'}
      exercises={row.exercises}
      amount={amount}
      unit={unit}
    />
  );
}
