import { AccessibilityInfo, Pressable, Text, View } from 'react-native';

import {
  DAY_CHOICES,
  restOnDay,
  restOnWeekday,
  restWeekdays,
  setDays,
  weekdayOffset,
  type Draft,
  type Weekday,
} from '@/challenges/builder';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { Segments } from '@/components/segments';
import { addDays, dateParts, dayLabel, type Day } from '@/lib/day';
import { MAX_DAYS, minTrainingDays } from '@/workout/plan/plan';
import { trainingDays } from '@/workout/plan/schedule';

import { AmountInput } from './amount-input';

const mono = 'font-label text-xs tracking-widest text-muted';
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;
const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const NAMES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];

/**
 * Design 25b's end: how many days (typed, the slider, or 7/14/21/30), then the run on the real calendar
 * (25b·2): weekday chips head Mon–Sun columns, a tap rests that weekday every week; a square per run day
 * with its date, a tap rests just that day; day 1 (`from`) outlined amber, the days around the run faint.
 */
export function BuilderDays({
  draft,
  from,
  restLocked = false,
  onChange,
}: {
  draft: Draft;
  from: Day;
  /** An edit can't add rest days to a daily plan: runs following it would have their past rewritten. */
  restLocked?: boolean;
  onChange: (next: (d: Draft) => Draft) => void;
}) {
  const colors = useColors();
  const resting = restWeekdays(draft, from);
  const start = weekdayOffset(from);
  const training = trainingDays(draft);
  // shortcut: a cell per day, so a 365-day run draws 53 rows; collapse past a few weeks if it stutters.
  const cells = Math.ceil((start + draft.days) / 7) * 7;
  /** A tap that would leave too few training days for the plan (growth and tests need more): felt, and said. */
  const refuse = () => {
    haptic('reject');
    const least = minTrainingDays(draft);
    AccessibilityInfo.announceForAccessibility(
      least === 1 ? 'At least one day has to train.' : `This plan needs ${least} training days.`,
    );
  };
  return (
    <>
      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>DAYS</Text>
          <Text className={mono}>ENDS {dayLabel(addDays(from, draft.days - 1))}</Text>
        </View>
        <AmountInput
          value={draft.days}
          range={{ min: 1, max: 30, step: 1 }}
          limit={MAX_DAYS}
          labels={['DAYS']}
          name="Days"
          onChange={(days) => {
            if (days !== 'max') onChange((d) => setDays(d, days));
          }}
        />
        <Segments
          choices={DAY_CHOICES}
          value={draft.days}
          onChange={(days) => onChange((d) => setDays(d, days))}
        />
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>REST DAYS</Text>
          <Text className={mono} style={{ color: colors.chalk }}>
            {training} TRAINING · {draft.days - training} REST
          </Text>
        </View>
        {!restLocked && (
          // Drawn rather than the house Chip so each sits over its calendar column. Padded so the chips'
          // 48 touch height stays inside the row (Android drops touches outside it).
          <View className="-my-1.5 flex-row py-1.5" style={{ gap: 6 }}>
            {WEEKDAYS.map((weekday) => {
              const on = resting[weekday];
              return (
                <Pressable
                  key={weekday}
                  accessibilityRole="switch"
                  accessibilityLabel={`Rest on ${NAMES[weekday]}`}
                  accessibilityState={{ checked: on }}
                  // 36 tall drawn, 48 to touch.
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
        <View className="flex-row flex-wrap" style={{ marginHorizontal: -3 }}>
          {Array.from({ length: cells }, (_, k) => {
            const i = k - start;
            const day = addDays(from, i);
            const { date, month } = dateParts(day);
            const inRun = i >= 0 && i < draft.days;
            const rest = inRun && draft.schedule?.[i] === 'rest';
            const first = i === 0;
            const named = first || (inRun && date === 1);
            const label = `${dayLabel(day)}, day ${i + 1}, ${rest ? 'rest' : 'training'}`;
            return (
              <View key={k} className="aspect-square p-[3px]" style={{ width: `${100 / 7}%` }}>
                {inRun ? (
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityLabel={label}
                    accessibilityState={{ checked: rest, disabled: restLocked }}
                    disabled={restLocked}
                    onPress={() => {
                      const next = restOnDay(draft, i, !rest);
                      if (next === draft) return refuse();
                      haptic(rest ? 'toggle-off' : 'toggle-on');
                      onChange(() => next);
                    }}
                    className="flex-1 rounded-[10px] px-[7px] py-1.5"
                    style={{
                      borderWidth: first ? 1.5 : 1,
                      borderStyle: rest ? 'dashed' : 'solid',
                      borderColor: first ? colors.mark : colors.edge,
                      backgroundColor: rest ? 'transparent' : colors.surface,
                    }}
                  >
                    <Text
                      className="font-label text-[13px]"
                      style={{ color: rest ? colors.faint : first ? colors.mark : colors.chalk }}
                    >
                      {date}
                    </Text>
                    {/* One second line: a rest says so; else the month on day 1 and each 1st. */}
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
        <Text className="font-sans text-sm text-muted">
          {restLocked
            ? "Rest days can't be added to a challenge you're running every day. Create a new one to rest on some days."
            : 'Tap a date to rest that day, or a weekday to rest on it every week.'}
        </Text>
      </View>
    </>
  );
}
