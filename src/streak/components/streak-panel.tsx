import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';

import { Icon } from '@/components/icon';
import { haptic } from '@/components/haptics';
import { Tag } from '@/components/tag';
import { dayAt, dayWords, weeks } from './streak-grid';
import { EARN_EVERY, HOLD, type DayKind, type Streak } from '@/streak/streak';
import { useColors } from '@/components/colors';
import { PlainView } from '@/components/plain';
import type { Colors } from '@/theme';
import { addDays, dateParts, type Day } from '@/lib/day';

const STATUS: Record<Streak['status'], string> = {
  atRisk: 'Do any set today to keep it.',
  done: 'Today counts. See you tomorrow.',
  slipped: 'Yesterday slipped. Any set today starts again.',
  start: 'Any set today starts your streak.',
  rest: 'Rest day. Your streak is protected.',
};

function cellLook(kind: DayKind, colors: Colors): ViewStyle {
  if (kind === 'alive') return { backgroundColor: colors.accent };
  if (kind === 'rest') return { borderWidth: 1, borderColor: colors.muted };
  if (kind === 'frozen') return { borderWidth: 1, borderColor: colors.soft };
  if (kind === 'missed') return { backgroundColor: colors.line };
  if (kind === 'open') return { borderWidth: 1.5, borderColor: colors.accent };
  if (kind === 'before') return { backgroundColor: colors.surface };
  return {};
}

const grid = StyleSheet.create({
  row: { flexDirection: 'row', gap: 3 },
  week: { flex: 1, gap: 3 },
  month: { flex: 1 },
  cell: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 4 },
  dash: { height: 1, width: 6 },
  key: { width: 10, height: 10, borderRadius: 4 },
});

function Grid({
  today,
  kind,
  freezes,
  picked,
  onPick,
}: {
  today: Day;
  kind: Streak['kind'];
  freezes: boolean;
  picked: Day;
  onPick: (day: Day) => void;
}) {
  const colors = useColors();
  const columns = weeks(today);
  const month = (week: Day[]) => dateParts(week[0]).month;
  const size = useRef({ width: 1, height: 1 });
  const pick = (day: Day | null) => {
    if (!day || day === picked) return;
    haptic('select');
    onPick(day);
  };
  const tap = useTapGesture({
    runOnJS: true,
    onActivate: (e) => pick(dayAt(today, e.x, e.y, size.current.width, size.current.height)),
  });
  return (
    <View className="gap-2">
      <View aria-hidden className="h-4 flex-row gap-0.75">
        {columns.map((week, i) => (
          <PlainView key={week[0]} style={grid.month}>
            {i > 0 && month(week) !== month(columns[i - 1]) && (
              <Text className="absolute w-10 font-label text-xs tracking-widest text-muted">
                {month(week)}
              </Text>
            )}
          </PlainView>
        ))}
      </View>
      <GestureDetector gesture={tap}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Last 13 weeks of your streak, a square per day"
          accessibilityValue={{
            text: `${dayWords(picked, kind(picked), today)}${kind(picked) === 'alive' ? ' · DONE' : ''}`,
          }}
          accessibilityActions={[
            { name: 'increment' },
            { name: 'decrement' },
            { name: 'activate' },
          ]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) => {
            if (actionName === 'activate') return;
            const day = addDays(picked, actionName === 'increment' ? 1 : -1);
            if (day >= columns[0][0] && day <= today) pick(day);
          }}
          onLayout={({ nativeEvent: { layout } }) => {
            size.current = { width: layout.width, height: layout.height };
          }}
          style={grid.row}
        >
          {columns.map((week) => (
            <PlainView key={week[0]} style={grid.week}>
              {week.map((day) => (
                <PlainView
                  key={day}
                  style={[
                    grid.cell,
                    cellLook(kind(day), colors),
                    {
                      outlineWidth: day === picked ? 1.5 : 0,
                      outlineColor: colors.chalk,
                      outlineStyle: 'solid',
                    },
                  ]}
                >
                  {kind(day) === 'rest' && (
                    <PlainView style={[grid.dash, { backgroundColor: colors.muted }]} />
                  )}
                  {kind(day) === 'frozen' && <Icon name="ac_unit" size={12} color={colors.soft} />}
                </PlainView>
              ))}
            </PlainView>
          ))}
        </View>
      </GestureDetector>
      <View aria-hidden className="mt-1 flex-row gap-4">
        {(
          [
            ['DONE', 'alive'],
            ['REST', 'rest'],
            ['FROZEN', 'frozen'],
            ['MISSED', 'missed'],
          ] as const
        )
          .filter(([label]) => freezes || label !== 'FROZEN')
          .map(([label, cell]) => (
            <View key={label} className="flex-row items-center gap-1.5">
              <PlainView style={[grid.key, cellLook(cell, colors)]} />
              <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
            </View>
          ))}
      </View>
    </View>
  );
}

export function StreakPanel({
  streak,
  today,
  picked,
  onPick,
}: {
  streak: Streak;
  today: Day;
  picked: Day;
  onPick: (day: Day) => void;
}) {
  const colors = useColors();
  const { current, best, trained, freezes, held, toNext, lost, status, kind } = streak;
  const hint =
    toNext === null
      ? 'Both held'
      : !trained
        ? `${EARN_EVERY} days in a row earns one`
        : `${toNext} more ${toNext === 1 ? 'day' : 'days'} earns one`;
  return (
    <View className="gap-6">
      <View className="gap-2">
        <View
          accessible
          accessibilityLabel={`${current} ${current === 1 ? 'day' : 'days'} in your streak${best > current ? `, best ${best}` : ''}`}
          className="flex-row items-baseline gap-3"
        >
          <Text
            maxFontSizeMultiplier={1}
            className={`font-sans text-6xl font-thin leading-numeral tracking-tighter ${
              status === 'done' ? 'text-mark' : current > 0 ? 'text-chalk' : 'text-faint'
            }`}
          >
            {current}
          </Text>
          <Text className="font-label text-xs tracking-widest text-muted">
            DAY STREAK
            {best > current ? ` · BEST ${best}` : ''}
          </Text>
        </View>
        <View className="mt-2 flex-row items-center gap-2.5">
          {status === 'atRisk' && <View className="size-1.5 rounded-full bg-accent" />}
          <Text className="shrink font-sans text-base text-soft">
            {status === 'rest' && current === 0
              ? 'Rest day. Your next workout starts your streak.'
              : STATUS[status]}
          </Text>
        </View>
      </View>

      <Grid today={today} kind={kind} freezes={freezes} picked={picked} onPick={onPick} />

      {freezes ? (
        <View className="h-14 flex-row items-center justify-between border-t border-line">
          <Text className="font-label text-xs tracking-widest text-muted">FREEZES</Text>
          <View className="flex-row items-center gap-3">
            <Text className="font-sans text-sm text-muted">{hint}</Text>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={`${held} of ${HOLD} freezes held`}
              className="flex-row gap-1"
            >
              {Array.from({ length: HOLD }, (_, i) => (
                <Icon
                  key={i}
                  name="ac_unit"
                  size={20}
                  color={i < held ? colors.chalk : colors.edge}
                />
              ))}
            </View>
          </View>
        </View>
      ) : (
        <FreeFreezes lost={lost} />
      )}
    </View>
  );
}

function FreeFreezes({ lost }: { lost: number }) {
  const colors = useColors();
  const router = useRouter();
  const hint =
    lost > 0
      ? `A freeze would have kept your ${lost} ${lost === 1 ? 'day' : 'days'}.`
      : 'Save your streak on a missed day.';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Freezes, Pro. ${hint}`}
      android_ripple={{ color: colors.line }}
      onPress={() => router.push({ pathname: '/pro', params: { from: 'freezes' } })}
      className="min-h-16 flex-row items-center justify-between gap-3 border-t border-line ios:active:opacity-70"
    >
      <View className="shrink gap-1">
        <View className="flex-row items-center gap-2">
          <Text className="font-label text-xs tracking-widest text-muted">FREEZES</Text>
          <Tag label="PRO" />
        </View>
        <Text className="font-sans text-sm text-muted">{hint}</Text>
      </View>
      <View className="flex-row items-center gap-1">
        {Array.from({ length: HOLD }, (_, i) => (
          <Icon key={i} name="ac_unit" size={20} color={colors.edge} />
        ))}
        <Icon name="chevron_right" size={20} color={colors.muted} />
      </View>
    </Pressable>
  );
}
