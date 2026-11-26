import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { ExerciseStack, StepsButton } from './exercise-stack';
import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';
import { ArmFigure } from '@/components/illustrations';
import type { CatalogEntry } from '@/challenges/catalog';
import { doneToday, restingToday, todayWord, type RunView } from '@/challenges/run-view';

const squares = StyleSheet.create({
  day: {
    width: 12,
    height: 12,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    borderRadius: 4,
    borderWidth: 1,
  },
  rest: { marginHorizontal: 2, marginBottom: 4, height: 1 },
});

function DayGrid({ run: { day, days, progress, restDays } }: { run: RunView }) {
  const colors = useColors();
  return (
    <View className="w-44 flex-row flex-wrap gap-1.5">
      {Array.from({ length: days }, (_, i) => {
        const share = progress[i] ?? 0;
        const today = i === day - 1 && share < 1;
        return (
          <View
            key={i}
            style={[
              squares.day,
              {
                borderColor: restDays?.includes(i)
                  ? colors.muted
                  : share > 0 || today
                    ? colors.accent
                    : colors.line,
              },
            ]}
          >
            {restDays?.includes(i) && (
              <View style={[squares.rest, { backgroundColor: colors.muted }]} />
            )}
            {share > 0 && (
              <View
                style={{ height: `${Math.round(share * 100)}%`, backgroundColor: colors.accent }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

export function JoinedCard({
  run,
  entry,
  fromCoach,
  arenaId,
  style,
}: {
  run: RunView;
  entry: CatalogEntry;
  fromCoach: boolean;
  arenaId: string | null;
  style?: ViewStyle;
}) {
  const colors = useColors();
  const done = doneToday(run);
  const resting = restingToday(run);
  const status = todayWord(run);
  const body = (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${entry.name}${fromCoach ? ', from your coach' : ''}${arenaId ? ', arena' : ''}${run.startsIn ? '' : `, day ${run.day} of ${run.days}`}, ${status.toLowerCase()}`}
      android_ripple={{ color: colors.line }}
      className="gap-5 p-5 ios:active:opacity-70"
    >
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          {resting ? (
            <Text className="text-muted">—</Text>
          ) : done ? (
            <Icon name="check" size={16} />
          ) : (
            <View className="size-1.5 rounded-full bg-accent" />
          )}
          <Text className="font-label text-xs tracking-widest text-muted">{status}</Text>
        </View>
        <Icon name="arrow_forward" size={20} />
      </View>

      <View className="flex-row items-end justify-between gap-3">
        <View className="shrink gap-2.5">
          <Text className="font-sans text-3xl font-light leading-none tracking-tight text-chalk">
            {entry.name}
          </Text>
          <DayGrid run={run} />
        </View>
        <View className="items-end gap-1">
          <Text
            maxFontSizeMultiplier={1}
            className="font-sans text-8xl font-extralight leading-numeral tracking-tighter text-chalk"
          >
            {run.startsIn ?? run.day}
          </Text>
          <Text className="font-label text-xs tracking-widest text-muted">
            {run.startsIn ? (run.startsIn === 1 ? 'DAY TO GO' : 'DAYS TO GO') : `OF ${run.days}`}
          </Text>
        </View>
      </View>

      <View className="flex-row items-center justify-between gap-3 border-t border-line pt-4">
        <ExerciseStack exercises={entry.steps.map((step) => step.exercise)} />
        {fromCoach && (
          <View className="flex-1 flex-row items-center justify-end gap-1.5">
            <ArmFigure size={16} weight={2.2} color={colors.mark} />
            <Text className="font-label text-xs tracking-widest text-mark">FROM COACH</Text>
          </View>
        )}
        {arenaId && (
          <View className="flex-1 flex-row items-center justify-end gap-1.5">
            <Icon name="swords" size={16} color={colors.mark} />
            <Text className="font-label text-xs tracking-widest text-mark">ARENA</Text>
          </View>
        )}
        <StepsButton entry={entry} />
      </View>
    </Pressable>
  );

  return (
    <View
      className="overflow-hidden rounded-3xl border border-line"
      style={[
        {
          backgroundImage: `radial-gradient(ellipse at 85% 15%, ${colors.surface} 0%, ${colors.ground} 70%)`,
        },
        style,
      ]}
    >
      <Link
        href={
          arenaId
            ? { pathname: '/arena/[id]', params: { id: arenaId } }
            : { pathname: '/challenge/[id]', params: { id: entry.id, run: run.id } }
        }
        asChild
      >
        {body}
      </Link>
    </View>
  );
}
