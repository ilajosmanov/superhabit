import { Pressable, StyleSheet, Text, View } from 'react-native';

import { dateWords, startOpen } from '@/arenas/arena-view';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { addDays, dateParts, daysBetween, type Day } from '@/lib/day';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

const styles = StyleSheet.create({
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  box: { flex: 1, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 6 },
  key: { width: 10, height: 10, borderRadius: 3 },
});

export function StartCalendar({
  today,
  start,
  days,
  onPick,
}: {
  today: Day;
  start: Day;
  days: number | null;
  onPick: (day: Day) => void;
}) {
  const colors = useColors();
  const first = addDays(today, -WEEKDAYS.indexOf(dateParts(today).weekday));
  const last = days === null ? null : addDays(start, days - 1);
  const shown = Math.max(42, Math.ceil((daysBetween(first, last ?? first) + 1) / 7) * 7);
  return (
    <View className="gap-2">
      <View className="flex-row">
        {LETTERS.map((letter, i) => (
          <Text key={i} className="flex-1 text-center font-label text-xs text-muted">
            {letter}
          </Text>
        ))}
      </View>
      <View className="flex-row flex-wrap" style={{ marginHorizontal: -3 }}>
        {Array.from({ length: shown }, (_, i) => {
          const day = addDays(first, i);
          const { date, month } = dateParts(day);
          const ahead = daysBetween(today, day);
          const open = startOpen(today, day);
          const isStart = day === start;
          const inRun = day >= start && (last === null || day <= last);
          const fade =
            last === null && inRun ? Math.max(0.25, 1 - daysBetween(start, day) / 30) : 1;
          const ink =
            ahead < 0 ? colors.faint : isStart ? colors.mark : inRun ? colors.chalk : colors.muted;
          return (
            <View key={day} style={styles.cell}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${dateWords(day)}${isStart ? ', start' : inRun ? ', in the arena' : ''}`}
                accessibilityState={{ selected: isStart, disabled: !open }}
                disabled={!open}
                onPress={() => {
                  if (isStart) return;
                  haptic('select');
                  onPick(day);
                }}
                style={[
                  styles.box,
                  {
                    borderWidth: isStart ? 1.5 : 1,
                    borderColor: isStart
                      ? colors.accent
                      : ahead === 0
                        ? colors.chalk
                        : open && !inRun
                          ? colors.line
                          : 'transparent',
                    backgroundColor: isStart || inRun ? colors.line : 'transparent',
                    opacity: fade,
                  },
                ]}
              >
                <Text className="font-label text-[13px]" style={{ color: ink }}>
                  {date}
                </Text>
                {date === 1 && (
                  <Text className="font-label text-[9px] tracking-widest" style={{ color: ink }}>
                    {month}
                  </Text>
                )}
              </Pressable>
            </View>
          );
        })}
      </View>
      <View className="flex-row gap-4">
        {[
          { label: 'START', style: { borderWidth: 1.5, borderColor: colors.accent } },
          { label: 'IN THE ARENA', style: { backgroundColor: colors.line } },
          { label: 'TODAY', style: { borderWidth: 1, borderColor: colors.chalk } },
        ].map((key) => (
          <View key={key.label} className="flex-row items-center gap-1.5">
            <View style={[styles.key, key.style]} />
            <Text className="font-label text-xs tracking-widest text-muted">{key.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
