import { AccessibilityInfo, Pressable, Text, View } from 'react-native';
import { t } from 'i18next';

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
const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

export function BuilderDays({
  draft,
  from,
  restLocked = false,
  onChange,
}: {
  draft: Draft;
  from: Day;
  restLocked?: boolean;
  onChange: (next: (d: Draft) => Draft) => void;
}) {
  const colors = useColors();
  const resting = restWeekdays(draft, from);
  const start = weekdayOffset(from);
  const training = trainingDays(draft);
  // shortcut: a cell per day, so a 365-day run draws 53 rows; collapse past a few weeks if it stutters.
  const cells = Math.ceil((start + draft.days) / 7) * 7;
  const refuse = () => {
    haptic('reject');
    const least = minTrainingDays(draft);
    AccessibilityInfo.announceForAccessibility(
      least === 1 ? t('challenges:days.needOne') : t('challenges:days.need', { count: least }),
    );
  };
  return (
    <>
      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>{t('challenges:days.days')}</Text>
          <Text className={mono}>
            {t('challenges:days.ends', { day: dayLabel(addDays(from, draft.days - 1)) })}
          </Text>
        </View>
        <AmountInput
          value={draft.days}
          range={{ min: 1, max: 30, step: 1 }}
          limit={MAX_DAYS}
          labels={[t('challenges:days.days')]}
          name={t('challenges:days.daysName')}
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
          <Text className={mono}>{t('challenges:days.restDays')}</Text>
          <Text className={mono} style={{ color: colors.chalk }}>
            {t('challenges:days.split', { training, rest: draft.days - training })}
          </Text>
        </View>
        {!restLocked && (
          <View className="-my-1.5 flex-row py-1.5" style={{ gap: 6 }}>
            {WEEKDAYS.map((weekday) => {
              const on = resting[weekday];
              return (
                <Pressable
                  key={weekday}
                  accessibilityRole="switch"
                  accessibilityLabel={t('challenges:days.restOn', {
                    weekday: t(`challenges:days.weekday.${weekday}`),
                  })}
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
                    {t(`challenges:days.letter.${weekday}`)}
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
            const label = t(rest ? 'challenges:days.dayRest' : 'challenges:days.dayTraining', {
              day: dayLabel(day),
              n: i + 1,
            });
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
                    {(rest || named) && (
                      <Text
                        className="font-label text-[9px] tracking-widest"
                        style={{ color: rest ? colors.faint : first ? colors.mark : colors.muted }}
                      >
                        {rest ? t('challenges:days.rest') : month}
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
          {restLocked ? t('challenges:days.locked') : t('challenges:days.hint')}
        </Text>
      </View>
    </>
  );
}
