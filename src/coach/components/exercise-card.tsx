import { StyleSheet, Text, View } from 'react-native';

import { ExerciseChart, toneColor } from './charts';
import type { Month } from '@/coach/month';
import { headlineOf } from '@/coach/month-view';
import type { Chart } from '@/coach/review';
import { useColors } from '@/components/colors';
import { FigureTile } from '@/components/figure-tile';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { capitalise } from '@/lib/text';

type Numbers = Month['exercises'][number];

const styles = StyleSheet.create({
  card: { gap: 20, borderRadius: 24, borderWidth: 1, padding: 20 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headline: { marginLeft: -4, flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  labels: { gap: 6, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 20 },
  words: { flex: 1, gap: 4 },
  number: { width: 56, alignItems: 'flex-end', gap: 2 },
});

export const named = (exercise: ExerciseId) => capitalise(EXERCISES[exercise].name);

export function ExerciseCard({
  numbers,
  chart,
  line,
}: {
  numbers: Numbers;
  chart: Chart;
  line?: string;
}) {
  const colors = useColors();
  const { n, label, change } = headlineOf(numbers, chart);
  return (
    <View style={[styles.card, { borderColor: colors.line }]}>
      <View style={styles.title}>
        <FigureTile exercise={numbers.exercise} />
        <Text accessibilityRole="header" className="font-sans text-lg tracking-tight text-chalk">
          {named(numbers.exercise)}
        </Text>
      </View>
      <View
        accessible
        accessibilityLabel={`${n} ${label.toLowerCase()}, ${change.spoken}`}
        style={styles.headline}
      >
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          adjustsFontSizeToFit
          className="shrink font-sans text-[88px] font-extralight leading-numeral tracking-tighter text-chalk"
        >
          {n.toLocaleString('en')}
        </Text>
        <View style={styles.labels}>
          <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
          <Text
            className="font-label text-xs tracking-widest"
            style={{ color: toneColor(colors, change.tone) }}
          >
            {change.text}
          </Text>
        </View>
      </View>
      <ExerciseChart chart={chart} numbers={numbers} />
      {line && <Text className="font-sans text-base leading-normal text-soft">{line}</Text>}
    </View>
  );
}

export function SameList({ rows }: { rows: readonly { numbers: Numbers; line: string }[] }) {
  const colors = useColors();
  return (
    <View className="rounded-3xl border border-line px-5">
      {rows.map(({ numbers, line }, i) => {
        const { n, label } = headlineOf(numbers, 'none');
        const unit = numbers.best === null ? 'IN ALL' : numbers.unit === 'seconds' ? 'SEC' : 'REPS';
        return (
          <View
            key={numbers.exercise}
            accessible
            accessibilityLabel={`${named(numbers.exercise)}: ${n} ${label.toLowerCase()}. ${line}`}
            style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}
          >
            <FigureTile exercise={numbers.exercise} />
            <View style={styles.words}>
              <Text className="font-sans text-lg tracking-tight text-chalk">
                {named(numbers.exercise)}
              </Text>
              <Text className="font-sans text-sm leading-snug text-muted">{line}</Text>
            </View>
            <View style={styles.number}>
              <Text
                maxFontSizeMultiplier={1}
                className="font-sans text-3xl font-extralight leading-none tracking-tighter text-chalk"
              >
                {n.toLocaleString('en')}
              </Text>
              <Text className="font-label text-xs tracking-widest text-muted">{unit}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
