import { StyleSheet, Text, View } from 'react-native';

import { shortDate, spokenUnit, testBars } from './test-bars';
import type { CHARTS } from '@/coach/review';
import { WEEKDAYS, type Month } from '@/coach/month';
import { useColors } from '@/components/colors';
import { EXERCISES } from '@/exercises/registry';

type Numbers = Month['exercises'][number];

const TALL = 64;

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  column: { flexGrow: 1, flexShrink: 1, flexBasis: '0%', alignItems: 'center', gap: 6 },
  bar: { width: '100%', maxWidth: 28, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  track: { height: 8, borderRadius: 4 },
  fill: { height: '100%', borderRadius: 4 },
  split: { flexDirection: 'row', height: 8, gap: 2 },
  part: { height: '100%', borderRadius: 4 },
});

export function LineChart({
  chart,
  numbers,
}: {
  chart: (typeof CHARTS)[number];
  numbers: Numbers;
}) {
  if (chart === 'tests') return <TestsChart numbers={numbers} />;
  if (chart === 'total') return <TotalChart numbers={numbers} />;
  if (chart === 'missed') return <MissedChart numbers={numbers} />;
  return null;
}

function TestsChart({ numbers }: { numbers: Numbers }) {
  const colors = useColors();
  const { tests, label } = testBars(numbers);
  const top = Math.max(1, ...tests.map(({ amount }) => amount));
  return (
    <View accessible accessibilityLabel={label} className="gap-2">
      <Text className="font-label text-xs tracking-widest text-muted">
        MAX TESTS · {numbers.unit.toUpperCase()}
      </Text>
      <View style={styles.columns}>
        {tests.map(({ day, amount }, i) => (
          <View key={day} style={styles.column}>
            <Text className="font-sans text-base text-chalk">{amount}</Text>
            <View
              style={[
                styles.bar,
                {
                  height: Math.max(2, (amount / top) * TALL),
                  backgroundColor: i === tests.length - 1 ? colors.accent : colors.edge,
                },
              ]}
            />
            <Text numberOfLines={1} className="font-label text-xs tracking-wider text-muted">
              {shortDate(day)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function TotalChart({ numbers }: { numbers: Numbers }) {
  const colors = useColors();
  const { total, totalBefore } = numbers;
  const top = Math.max(1, total, totalBefore);
  const rows = [
    { label: '30 DAYS BEFORE', n: totalBefore, color: colors.edge },
    { label: 'LAST 30 DAYS', n: total, color: colors.accent },
  ];
  return (
    <View
      accessible
      accessibilityLabel={`${EXERCISES[numbers.exercise].name} in all: ${totalBefore} ${spokenUnit(numbers)} the 30 days before, ${total} the last 30 days`}
      className="gap-3"
    >
      <Text className="font-label text-xs tracking-widest text-muted">
        {numbers.unit.toUpperCase()} IN ALL
      </Text>
      {rows.map(({ label, n, color }) => (
        <View key={label} className="gap-1.5">
          <View className="flex-row justify-between">
            <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
            <Text className="font-sans text-base text-chalk">{n.toLocaleString('en')}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: colors.line }]}>
            <View style={[styles.fill, { width: `${(n / top) * 100}%`, backgroundColor: color }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

function MissedChart({ numbers }: { numbers: Numbers }) {
  const colors = useColors();
  const short = Math.min(numbers.missedGoals, numbers.sets);
  const reached = numbers.sets - short;
  return (
    <View
      accessible
      accessibilityLabel={`${EXERCISES[numbers.exercise].name} sets: ${reached} reached the goal, ${short} stopped short`}
      className="gap-2"
    >
      <View style={styles.split}>
        {reached > 0 && (
          <View style={[styles.part, { flexGrow: reached, backgroundColor: colors.accent }]} />
        )}
        <View style={[styles.part, { flexGrow: short, backgroundColor: colors.warn }]} />
      </View>
      <View className="flex-row justify-between gap-4">
        <Text className="font-label text-xs tracking-widest text-muted">
          {reached} REACHED THE GOAL
        </Text>
        <Text className="font-label text-xs tracking-widest text-muted">{short} STOPPED SHORT</Text>
      </View>
    </View>
  );
}

const SPOKEN_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function WeekdayBars({ trained }: { trained: Month['trainedByWeekday'] }) {
  const colors = useColors();
  const top = Math.max(1, ...WEEKDAYS.map((day) => trained[day]));
  return (
    <View
      accessible
      accessibilityLabel={`Days trained by weekday: ${WEEKDAYS.map((day, i) => `${SPOKEN_DAYS[i]} ${trained[day]}`).join(', ')}`}
      style={styles.columns}
    >
      {WEEKDAYS.map((day) => (
        <View key={day} style={styles.column}>
          <Text className="font-sans text-sm text-soft">{trained[day]}</Text>
          <View
            style={[
              styles.bar,
              {
                height: Math.max(2, (trained[day] / top) * TALL),
                backgroundColor: trained[day] > 0 ? colors.accent : colors.line,
              },
            ]}
          />
          <Text className="font-label text-xs tracking-widest text-muted">{day.charAt(0)}</Text>
        </View>
      ))}
    </View>
  );
}
