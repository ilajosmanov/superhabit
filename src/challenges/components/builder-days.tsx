import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  DAY_CHOICES,
  RUN_MAX,
  restOnWeekday,
  restWeekdays,
  setDays,
  weekdayOffset,
  type Draft,
  type Weekday,
} from '@/challenges/builder';
import { useColors } from '@/components/colors';
import { DateField } from '@/components/date-field';
import { haptic } from '@/components/haptics';
import { Icon } from '@/components/icon';
import { Segments } from '@/components/segments';
import { addDays, dateParts, dayLabel, daysBetween, today, type Day } from '@/lib/day';
import { minTrainingDays } from '@/workout/plan/plan';
import { trainingDays } from '@/workout/plan/schedule';

const mono = 'font-label text-xs tracking-widest text-muted';
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;
const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const START_AHEAD = 60;
const NAMES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];

function RunDate({
  label,
  day,
  align,
  editable = false,
}: {
  label: string;
  day: Day;
  align: 'start' | 'end';
  editable?: boolean;
}) {
  const colors = useColors();
  const { weekday, date, month } = dateParts(day);
  const sub = label === 'STARTS' && day === today() ? 'TODAY' : weekday;
  return (
    <View
      className="gap-2"
      style={[
        { alignItems: align === 'start' ? 'flex-start' : 'flex-end' },
        editable && [styles.field, { borderColor: colors.edge }],
      ]}
    >
      <View className="flex-row items-center gap-1.5">
        <Text className={mono}>{label}</Text>
        {editable && <Icon name="calendar_month" size={14} color={colors.mark} />}
      </View>
      <Text className="font-sans text-7xl font-extralight leading-numeral tracking-tighter text-chalk">
        {date}
      </Text>
      <Text className="font-label text-xs tracking-widest text-chalk">
        {sub} · {month}
      </Text>
    </View>
  );
}

export function BuilderDays({
  draft,
  from,
  restLocked = false,
  dated = true,
  onStart,
  onChange,
}: {
  draft: Draft;
  from: Day;
  restLocked?: boolean;
  dated?: boolean;
  onStart?: (day: Day) => void;
  onChange: (next: (d: Draft) => Draft) => void;
}) {
  const colors = useColors();
  const resting = restWeekdays(draft, from);
  const start = weekdayOffset(from);
  const training = trainingDays(draft);
  const end = addDays(from, draft.days - 1);
  const refuse = () => {
    haptic('reject');
    const least = minTrainingDays(draft);
    AccessibilityInfo.announceForAccessibility(
      least === 1 ? 'At least one day has to train.' : `This plan needs ${least} training days.`,
    );
  };
  return (
    <>
      <View className="gap-5">
        <Text className={mono}>THE RUN</Text>
        {dated && (
          <View className="flex-row items-end justify-between">
            <View style={styles.side}>
              {onStart ? (
                <DateField
                  value={from}
                  min={today()}
                  max={addDays(today(), START_AHEAD)}
                  label={`Starts ${dayLabel(from)}`}
                  onChange={onStart}
                >
                  <RunDate label="STARTS" day={from} align="start" editable />
                </DateField>
              ) : (
                <RunDate label="STARTS" day={from} align="start" />
              )}
            </View>
            <View className="items-center gap-2 px-3 pb-7">
              <Text className="font-label text-xs tracking-widest text-chalk">
                {draft.days} {draft.days === 1 ? 'DAY' : 'DAYS'}
              </Text>
              <View style={[styles.arrow, { backgroundColor: colors.faint }]} />
            </View>
            <View style={styles.side}>
              <DateField
                value={end}
                min={from}
                max={addDays(from, RUN_MAX - 1)}
                label={`Ends ${dayLabel(end)}`}
                onChange={(day) => onChange((d) => setDays(d, daysBetween(from, day) + 1))}
              >
                <RunDate label="ENDS" day={end} align="end" editable />
              </DateField>
            </View>
          </View>
        )}

        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${draft.days} days, ${training} to train, ${draft.days - training} to rest`}
          className="flex-row items-end"
          style={styles.strip}
        >
          {Array.from({ length: draft.days }, (_, i) => {
            const rest = draft.schedule?.[i] === 'rest';
            const weekStart = i > 0 && (start + i) % 7 === 0;
            return (
              <View
                key={i}
                style={[
                  styles.bar,
                  weekStart && styles.weekStart,
                  rest
                    ? [styles.rest, { backgroundColor: colors.line }]
                    : { backgroundColor: i === 0 ? colors.mark : colors.soft },
                ]}
              />
            );
          })}
        </View>

        <Segments
          choices={DAY_CHOICES}
          value={draft.days}
          onChange={(days) => onChange((d) => setDays(d, days))}
        />
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>REST EVERY</Text>
          <Text className={mono} style={{ color: colors.chalk }}>
            {training} TRAINING · {draft.days - training} REST
          </Text>
        </View>
        {restLocked ? (
          <Text className="font-sans text-sm text-muted">
            Rest days can't be added to a challenge you're running every day. Create a new one to
            rest on some days.
          </Text>
        ) : (
          <View className="-my-1.5 flex-row py-1.5" style={{ gap: 6 }}>
            {WEEKDAYS.map((weekday) => {
              const on = resting[weekday];
              return (
                <Pressable
                  key={weekday}
                  accessibilityRole="switch"
                  accessibilityLabel={`Rest on ${NAMES[weekday]}`}
                  accessibilityState={{ checked: on }}
                  hitSlop={{ top: 6, bottom: 6 }}
                  onPress={() => {
                    const next = restOnWeekday(draft, weekday, from, !on);
                    if (next === draft) return refuse();
                    haptic(on ? 'toggle-off' : 'toggle-on');
                    onChange(() => next);
                  }}
                  className="h-9 flex-1 items-center justify-center rounded-full border"
                  style={{
                    borderColor: colors.edge,
                    backgroundColor: on ? colors.line : 'transparent',
                  }}
                >
                  <Text
                    className="font-sans text-sm font-medium"
                    style={{ color: on ? colors.chalk : colors.soft }}
                  >
                    {LETTERS[weekday]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  arrow: { width: 40, height: 1.5 },
  side: { flex: 1 },
  field: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  strip: { height: 36, gap: 2 },
  bar: { flex: 1, height: 36, borderRadius: 2 },
  rest: { height: 6 },
  weekStart: { marginLeft: 3 },
});
