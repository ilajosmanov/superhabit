import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { WEEKDAYS, type Month } from '@/coach/month';
import { calendarOf, dayLine, missedRows, type Tone } from '@/coach/month-view';
import type { Chart } from '@/coach/review';
import { useColors } from '@/components/colors';
import { squares } from '@/components/day-squares';
import { haptic } from '@/components/haptics';
import { EXERCISES } from '@/exercises/registry';
import { dateParts, GRID_WEEKS, type Day } from '@/lib/day';
import { light, type Colors } from '@/theme';

type Numbers = Month['exercises'][number];

const TALL = 112;
const GRID_LABEL = 64;
const GRID_GAP = 12;
const SPOKEN_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const toneColor = (colors: Colors, tone: Tone) =>
  tone === 'up' ? colors.mark : tone === 'down' ? colors.warn : colors.muted;

export const dimAccent = (colors: Colors) => `${colors.accent}${colors === light ? '80' : '57'}`;

export const shortDate = (day: Day) => {
  const { date, month } = dateParts(day);
  return `${date} ${month}`;
};

const unitWord = ({ unit }: Numbers) => (unit === 'seconds' ? 'seconds' : 'reps');
const nameOf = ({ exercise }: Numbers) => EXERCISES[exercise].name;

const styles = StyleSheet.create({
  bars: { height: TALL, flexDirection: 'row', alignItems: 'flex-end' },
  bar: { flex: 1, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  reference: { position: 'absolute', left: 0, right: 0 },
  gridRow: { flexDirection: 'row', alignItems: 'center', gap: GRID_GAP },
  gridLabel: { width: GRID_LABEL },
  picks: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    left: GRID_LABEL + GRID_GAP,
    right: 0,
    flexDirection: 'row',
    gap: 5,
  },
  pick: { flex: 1 },
  picked: { position: 'absolute', top: 0, bottom: 0, left: -3, right: -3, borderRadius: 9 },
  cells: { flex: 1, flexDirection: 'row', gap: 5 },
  cell: { flex: 1, height: 24, borderRadius: 6 },
  key: { width: 10, height: 10, borderRadius: 3 },
  track: { flex: 1, height: 24, borderRadius: 6, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6 },
  total: { width: 44, alignItems: 'flex-end' },
});

export function Calendar({ month }: { month: Month }) {
  const colors = useColors();
  const weeks = calendarOf(month);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`The 30 days as squares, a column per week. Days trained by weekday: ${WEEKDAYS.map(
        (day, i) => `${SPOKEN_DAYS[i]} ${month.trainedByWeekday[day]}`,
      ).join(', ')}`}
      style={[squares.row, { width: `${(weeks.length / GRID_WEEKS) * 100}%` }]}
    >
      {weeks.map((week, i) => (
        <View key={i} style={squares.week}>
          {week.map((cell, weekday) => (
            <View
              key={weekday}
              style={[
                squares.cell,
                cell === null
                  ? null
                  : cell.trained
                    ? { backgroundColor: colors.accent }
                    : cell.last
                      ? { borderWidth: 1.5, borderColor: colors.accent }
                      : { backgroundColor: colors.line },
              ]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

function DashedLine({ color }: { color: string }) {
  return (
    <Svg width="100%" height={2}>
      <Line x1="0" y1="1" x2="100%" y2="1" stroke={color} strokeWidth={1.5} strokeDasharray="3 4" />
    </Svg>
  );
}

function usePickedDay(days: Numbers['days'], skip = 0) {
  const [chosen, setChosen] = useState<Day | null>(null);
  const [width, setWidth] = useState(0);
  const found = days.findIndex(({ day }) => day === chosen);
  const at = found === -1 ? days.length - 1 : found;
  const pick = (index: number) => {
    const day = days[index];
    if (day === undefined || index === at) return;
    haptic('select');
    setChosen(day.day);
  };
  return {
    picked: days[at],
    onLayout: (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    onPress: ({ nativeEvent }: GestureResponderEvent) => {
      const x = (nativeEvent.locationX - skip) / (width - skip);
      if (x < 0 || x > 1) return;
      pick(Math.min(days.length - 1, Math.floor(x * days.length)));
    },
    accessibilityRole: 'adjustable' as const,
    accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
    onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) =>
      pick(nativeEvent.actionName === 'increment' ? at + 1 : at - 1),
  };
}

function DayLine({ text }: { text: string }) {
  return (
    <Text accessibilityLiveRegion="polite" className="font-label text-xs tracking-wider text-chalk">
      {text}
    </Text>
  );
}

function BestBars({ numbers }: { numbers: Numbers }) {
  const colors = useColors();
  const { days, bestBefore } = numbers;
  const { picked, ...press } = usePickedDay(days);
  const top = Math.max(1, bestBefore ?? 0, ...days.map(({ best }) => best));
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last || !picked) return null;
  const before = bestBefore === null ? '' : `. The best before was ${bestBefore}`;
  const line = dayLine(numbers, 'best', picked);
  return (
    <View className="gap-3">
      <Pressable
        {...press}
        accessibilityLabel={`Your best ${nameOf(numbers)} set on each of ${days.length} days, from ${first.best} to ${last.best} ${unitWord(numbers)}${before}`}
        accessibilityValue={{ text: line }}
        className="gap-2"
      >
        <View pointerEvents="none" style={[styles.bars, { gap: days.length > 16 ? 2 : 5 }]}>
          {days.map(({ day, best }) => (
            <View
              key={day}
              style={[
                styles.bar,
                {
                  height: Math.max(2, (best / top) * TALL),
                  backgroundColor: day === picked.day ? colors.accent : dimAccent(colors),
                },
              ]}
            />
          ))}
          {bestBefore !== null && (
            <View style={[styles.reference, { top: TALL - (bestBefore / top) * TALL - 1 }]}>
              <DashedLine color={colors.muted} />
            </View>
          )}
        </View>
        <View pointerEvents="none" className="flex-row justify-between">
          <Text className="font-label text-xs tracking-widest text-subtle">
            {shortDate(first.day)}
          </Text>
          {bestBefore !== null && (
            <Text className="font-label text-xs tracking-widest text-subtle">╌ BEST BEFORE</Text>
          )}
          <Text className="font-label text-xs tracking-widest text-subtle">
            {shortDate(last.day)}
          </Text>
        </View>
      </Pressable>
      <DayLine text={line} />
    </View>
  );
}

function MissedGrid({ numbers }: { numbers: Numbers }) {
  const colors = useColors();
  const { days, rows } = missedRows(numbers);
  const { picked, ...press } = usePickedDay(days, GRID_LABEL + GRID_GAP);
  if (!picked) return null;
  const line = dayLine(numbers, 'missed', picked);
  const spoken = rows
    .map(({ label, cells }) => {
      const short = cells.filter((cell) => cell === 'short').length;
      return `${label.toLowerCase()}: ${short === 0 ? 'all reached the goal' : `${short} stopped short`}`;
    })
    .join('. ');
  return (
    <View className="gap-3">
      <Pressable
        {...press}
        accessibilityLabel={`${nameOf(numbers)} sets on the latest ${days.length} days. ${spoken}.`}
        accessibilityValue={{ text: line }}
        className="gap-2"
      >
        <View pointerEvents="none" style={styles.picks}>
          {days.map(({ day }) => (
            <View key={day} style={styles.pick}>
              {day === picked.day && (
                <View style={[styles.picked, { backgroundColor: colors.line }]} />
              )}
            </View>
          ))}
        </View>
        {rows.map(({ label, cells }) => (
          <View key={label} pointerEvents="none" style={styles.gridRow}>
            <View style={styles.gridLabel}>
              <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
            </View>
            <View style={styles.cells}>
              {cells.map((cell, i) => (
                <View
                  key={i}
                  style={[
                    styles.cell,
                    cell === 'reached'
                      ? { backgroundColor: colors.accent }
                      : cell === 'short'
                        ? { borderWidth: 1.5, borderColor: colors.warn }
                        : null,
                  ]}
                />
              ))}
            </View>
          </View>
        ))}
      </Pressable>
      <View className="gap-1.5 pl-[76px]">
        <View className="flex-row items-center gap-1.5">
          <View style={[styles.key, { backgroundColor: colors.accent }]} />
          <Text className="font-label text-xs tracking-widest text-subtle">REACHED THE GOAL</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View style={[styles.key, { borderWidth: 1.5, borderColor: colors.warn }]} />
          <Text className="font-label text-xs tracking-widest text-subtle">STOPPED BEFORE IT</Text>
        </View>
      </View>
      <DayLine text={line} />
    </View>
  );
}

function TotalBars({ numbers }: { numbers: Numbers }) {
  const colors = useColors();
  const { total, totalBefore } = numbers;
  const top = Math.max(1, total, totalBefore);
  const rows = [
    { label: 'BEFORE', n: totalBefore, color: colors.edge },
    { label: 'NOW', n: total, color: total < totalBefore ? colors.warn : colors.accent },
  ];
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${nameOf(numbers)} ${unitWord(numbers)} in all: ${totalBefore} the 30 days before, ${total} these 30 days`}
      className="gap-2.5"
    >
      {rows.map(({ label, n, color }) => (
        <View key={label} style={styles.gridRow}>
          <View style={styles.gridLabel}>
            <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: colors.line }]}>
            <View style={[styles.fill, { width: `${(n / top) * 100}%`, backgroundColor: color }]} />
          </View>
          <View style={styles.total}>
            <Text className="font-label text-xs tracking-wider text-chalk">
              {n.toLocaleString('en')}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function ExerciseChart({ chart, numbers }: { chart: Chart; numbers: Numbers }) {
  if (chart === 'best') return <BestBars numbers={numbers} />;
  if (chart === 'missed') return <MissedGrid numbers={numbers} />;
  if (chart === 'total') return <TotalBars numbers={numbers} />;
  return null;
}
