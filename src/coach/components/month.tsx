import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Calendar, shortDate, toneColor } from './charts';
import { ExerciseCard, named, SameList } from './exercise-card';
import { ProTeaser } from './pro-teaser';
import { ShapeChart } from './shape';
import type { Month } from '@/coach/month';
import { daysChange, plainNote } from '@/coach/month-view';
import { chartFor, type Review } from '@/coach/review';
import { MIN_SPOKES, monthSpokes, type Untrained } from '@/coach/shape';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { ArmFigure } from '@/components/illustrations';
import { Tag } from '@/components/tag';

const GROUPS = [
  { key: 'stronger', label: '▲ STRONGER', tone: 'up' },
  { key: 'weaker', label: '▼ WEAKER', tone: 'down' },
  { key: 'same', label: '= THE SAME', tone: 'same' },
] as const;

const GHOSTS = [128, 96, 112];

const styles = StyleSheet.create({
  ghost: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  ghostTile: { width: 32, height: 32, borderRadius: 8 },
  ghostLines: { flex: 1, gap: 6 },
  ghostLine: { height: 8, borderRadius: 4 },
  ghostShort: { width: 72, height: 6, borderRadius: 3 },
});

export function MonthTop({
  month,
  sentence,
  children,
}: {
  month: Month;
  sentence: string;
  children?: ReactNode;
}) {
  const colors = useColors();
  const change = daysChange(month.trainedDays, month.trainedDaysBefore);
  const days = month.trainedDays === 1 ? 'DAY TRAINED' : 'DAYS TRAINED';
  return (
    <View className="gap-6">
      <View className="gap-4">
        <Text className="font-label text-xs tracking-widest text-muted">
          {shortDate(month.from)} – {shortDate(month.to)}
        </Text>
        <View className="flex-row items-end gap-3">
          <View
            accessible
            accessibilityLabel={`${month.trainedDays} ${days.toLowerCase()} in the last 30${change ? `, ${change.spoken}` : ''}`}
            className="flex-1 gap-4"
          >
            <Text
              maxFontSizeMultiplier={1}
              className="-ml-2 font-sans text-[144px] font-extralight leading-numeral tracking-tighter text-chalk"
            >
              {month.trainedDays}
            </Text>
            <View className="gap-1.5">
              <Text className="font-label text-xs tracking-widest text-chalk">{days}</Text>
              {change && (
                <Text
                  className="font-label text-xs tracking-widest"
                  style={{ color: toneColor(colors, change.tone) }}
                >
                  {change.text}
                </Text>
              )}
            </View>
          </View>
          <Calendar month={month} />
        </View>
      </View>
      <Text className="font-sans text-lg leading-relaxed tracking-tight text-soft">{sentence}</Text>
      {children}
    </View>
  );
}

export function LockRow({ onPro }: { onPro: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="What the coach says about your month is part of Pro"
      onPress={onPro}
      android_ripple={{ color: colors.line }}
      className="-mt-2 min-h-11 flex-row items-center gap-3 ios:active:opacity-70"
    >
      <ArmFigure size={20} color={colors.muted} weight={1.9} />
      <Text className="flex-1 font-sans text-[15px] text-muted">
        The coach reads these numbers for you
      </Text>
      <Tag label="PRO" />
    </Pressable>
  );
}

export function ShapeSection({
  month,
  line,
  untrained,
}: {
  month: Month;
  line?: string;
  untrained?: Untrained;
}) {
  const spokes = monthSpokes(month);
  if (spokes.length < MIN_SPOKES) return null;
  return (
    <View className="gap-3">
      <ShapeChart spokes={spokes} then="A MONTH AGO" untrained={untrained} />
      <Text className="text-center font-label text-xs tracking-wider text-subtle">
        SPOKE = YOUR BEST SET · RINGS = LEVELS 1–5
      </Text>
      {line && (
        <Text className="mt-3 font-sans text-lg leading-relaxed tracking-tight text-soft">
          {line}
        </Text>
      )}
    </View>
  );
}

function GroupLabel({ label, tone }: { label: string; tone: 'up' | 'down' | 'same' }) {
  const colors = useColors();
  return (
    <Text
      accessibilityRole="header"
      className="font-label text-xs tracking-widest"
      style={{ color: toneColor(colors, tone) }}
    >
      {label}
    </Text>
  );
}

const numbersOf = (month: Month, exercise: string) =>
  month.exercises.find((one) => one.exercise === exercise && one.best !== null);

function NotTrained({ month }: { month: Month }) {
  const names = month.exercises
    .filter(({ best }) => best === null)
    .map(({ exercise }) => named(exercise));
  if (names.length === 0) return null;
  return (
    <View className="gap-3">
      <GroupLabel label="NOT TRAINED" tone="same" />
      <Text className="font-sans text-base leading-normal text-muted">{names.join(', ')}</Text>
    </View>
  );
}

export function ReviewExercises({ month, review }: { month: Month; review: Review }) {
  return (
    <>
      {GROUPS.map(({ key, label, tone }) => {
        const lines = review[key].flatMap((line) => {
          const numbers = numbersOf(month, line.exercise);
          return numbers ? [{ ...line, numbers }] : [];
        });
        if (lines.length === 0) return null;
        return (
          <View key={key} className="gap-3">
            <GroupLabel label={label} tone={tone} />
            {key === 'same' ? (
              <SameList rows={lines.map(({ numbers, text }) => ({ numbers, line: text }))} />
            ) : (
              lines.map(({ numbers, text, chart }) => (
                <ExerciseCard key={numbers.exercise} numbers={numbers} chart={chart} line={text} />
              ))
            )}
          </View>
        );
      })}
      <NotTrained month={month} />
    </>
  );
}

export function AllExercises({ month }: { month: Month }) {
  const charted = month.exercises.flatMap((numbers) =>
    numbers.best === null ? [] : [{ numbers, chart: chartFor(numbers) }],
  );
  const plain = charted.filter(({ chart }) => chart === 'none');
  return (
    <>
      <View className="gap-3">
        <GroupLabel label="EXERCISES" tone="same" />
        {charted.map(({ numbers, chart }) =>
          chart === 'none' ? null : (
            <ExerciseCard key={numbers.exercise} numbers={numbers} chart={chart} />
          ),
        )}
        {plain.length > 0 && (
          <SameList rows={plain.map(({ numbers }) => ({ numbers, line: plainNote(numbers) }))} />
        )}
      </View>
      <NotTrained month={month} />
    </>
  );
}

export function LockedPlan({ onPro }: { onPro: () => void }) {
  const colors = useColors();
  return (
    <ProTeaser
      title="Your next month, planned from these numbers"
      sentence="The coach tells you what each chart means and builds your next challenges from it: what to raise, what to ease, what to move first."
      onPro={onPro}
    >
      <View className="gap-2">
        {GHOSTS.map((width) => (
          <View key={width} style={[styles.ghost, { borderColor: colors.edge }]}>
            <View style={[styles.ghostTile, { backgroundColor: colors.line }]} />
            <View style={styles.ghostLines}>
              <View style={[styles.ghostLine, { width, backgroundColor: colors.line }]} />
              <View style={[styles.ghostShort, { backgroundColor: colors.line }]} />
            </View>
            <Icon name="lock" size={18} color={colors.subtle} />
          </View>
        ))}
      </View>
    </ProTeaser>
  );
}
