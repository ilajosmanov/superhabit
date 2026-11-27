import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  restOnDay,
  restOnWeekday,
  restWeekdays,
  weekdayOffset,
  type Draft,
  type Weekday,
} from '@/challenges/builder';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { addDays, dateParts, dayLabel, type Day } from '@/lib/day';
import { minTrainingDays } from '@/workout/plan/plan';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;
const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const NAMES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];

export function RunCalendar({
  draft,
  start,
  onChange,
}: {
  draft: Draft;
  start: Day;
  onChange: (next: Draft) => void;
}) {
  const colors = useColors();
  const offset = weekdayOffset(start);
  const resting = restWeekdays(draft, start);
  const weeks = Math.ceil((offset + draft.days) / 7);
  const refuse = () => {
    haptic('reject');
    const least = minTrainingDays(draft);
    AccessibilityInfo.announceForAccessibility(
      least === 1 ? 'At least one day has to train.' : `This plan needs ${least} training days.`,
    );
  };
  const toggle = (next: Draft, on: boolean) => {
    if (next === draft) return refuse();
    haptic(on ? 'toggle-off' : 'toggle-on');
    onChange(next);
  };
  return (
    <View style={styles.grid}>
      <View style={styles.week}>
        {WEEKDAYS.map((weekday) => {
          const inRun = (weekday - offset + 7) % 7 < draft.days;
          const on = inRun && resting[weekday];
          return (
            <View key={weekday} style={styles.head}>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel={`Rest on ${NAMES[weekday]}`}
                accessibilityState={{ checked: on, disabled: !inRun }}
                disabled={!inRun}
                onPress={() => toggle(restOnWeekday(draft, weekday, start, !on), on)}
                style={[
                  styles.letter,
                  { borderColor: colors.edge, backgroundColor: on ? colors.line : 'transparent' },
                ]}
              >
                <Text
                  className="font-sans text-sm font-medium"
                  style={{ color: !inRun ? colors.faint : on ? colors.chalk : colors.soft }}
                >
                  {LETTERS[weekday]}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      {Array.from({ length: weeks }, (_, week) => (
        <View key={week} style={styles.week}>
          {WEEKDAYS.map((weekday) => {
            const i = week * 7 + weekday - offset;
            const day = addDays(start, i);
            const { date, month } = dateParts(day);
            const inRun = i >= 0 && i < draft.days;
            const rest = inRun && draft.schedule?.[i] === 'rest';
            const first = i === 0;
            const named = first || (inRun && date === 1);
            return (
              <View key={weekday} style={styles.slot}>
                {inRun ? (
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityLabel={`${dayLabel(day)}, day ${i + 1}, ${rest ? 'rest' : 'training'}`}
                    accessibilityState={{ checked: rest }}
                    onPress={() => toggle(restOnDay(draft, i, !rest), rest)}
                    style={[
                      styles.cell,
                      {
                        borderWidth: first ? 1.5 : 1,
                        borderStyle: rest ? 'dashed' : 'solid',
                        borderColor: first ? colors.mark : colors.edge,
                        backgroundColor: rest ? 'transparent' : colors.surface,
                      },
                    ]}
                  >
                    <Text
                      className="font-label text-[13px]"
                      style={{ color: rest ? colors.faint : first ? colors.mark : colors.chalk }}
                    >
                      {date}
                    </Text>
                    {(rest || named) && (
                      <Text
                        className="font-label text-[9px] tracking-widest"
                        style={{ color: rest ? colors.faint : first ? colors.mark : colors.muted }}
                      >
                        {rest ? 'REST' : month}
                      </Text>
                    )}
                  </Pressable>
                ) : (
                  <Text className="px-[7px] py-1.5 font-label text-[13px] text-faint">{date}</Text>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { marginHorizontal: -3, gap: 3 },
  week: { flexDirection: 'row' },
  head: { width: `${100 / 7}%`, paddingHorizontal: 3 },
  letter: {
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    borderWidth: 1,
  },
  slot: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  cell: { flex: 1, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 6 },
});
