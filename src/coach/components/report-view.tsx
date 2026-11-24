import { StyleSheet, Text, View } from 'react-native';

import { LineChart, WeekdayBars } from './charts';
import type { Suggestion } from '@/coach/challenge';
import { planLines } from '@/coach/plan-lines';
import type { Report } from '@/coach/report';
import type { Kept } from '@/coach/store';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { TonalButton } from '@/components/tonal-button';
import { EXERCISES } from '@/exercises/registry';
import { dateParts, type Day } from '@/lib/day';
import { capitalise } from '@/lib/text';

const styles = StyleSheet.create({
  tile: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
  },
});

const GROUPS = [
  { key: 'stronger', label: 'STRONGER' },
  { key: 'same', label: 'ABOUT THE SAME' },
  { key: 'weaker', label: 'WEAKER' },
] as const;

const shortDate = (day: Day) => {
  const { date, month } = dateParts(day);
  return `${date} ${month}`;
};

const writtenOn = (day: Day) =>
  new Date(`${day}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'long' });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function ReportView({
  kept: { report, started },
  onStart,
  onOpen,
  onChange,
  onAsk,
  onWrite,
}: {
  kept: Kept;
  onStart: (suggestion: number) => void;
  onOpen: (challengeId: string) => void;
  onChange: (suggestion: number) => void;
  onAsk: () => void;
  onWrite: () => void;
}) {
  const { month, review, next } = report;
  return (
    <Screen>
      <View className="gap-6">
        <View className="gap-2">
          <Text className="font-label text-xs tracking-widest text-muted">
            {shortDate(month.from)} – {shortDate(month.to)}
          </Text>
          <View
            accessible
            accessibilityLabel={`${plural(month.trainedDays, 'day', 'days')} trained in the last 30 days, ${month.trainedDaysBefore} in the 30 days before`}
            className="gap-2"
          >
            <View className="flex-row items-baseline gap-3">
              <Text
                maxFontSizeMultiplier={1}
                className="font-sans text-8xl font-extralight leading-numeral tracking-tighter text-chalk"
              >
                {month.trainedDays}
              </Text>
              <Text className="font-label text-xs tracking-widest text-muted">
                {month.trainedDays === 1 ? 'DAY TRAINED' : 'DAYS TRAINED'}
              </Text>
            </View>
            <Text className="font-sans text-sm text-muted">
              {month.trainedDaysBefore} in the 30 days before
            </Text>
          </View>
        </View>
        <WeekdayBars trained={month.trainedByWeekday} />
        <Text className="font-sans text-base leading-normal text-soft">{review.summary}</Text>
      </View>

      {GROUPS.map(({ key, label }) =>
        review[key].length === 0 ? null : (
          <View key={key} className="gap-4">
            <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
            {review[key].map((line) => (
              <Line key={line.exercise} line={line} report={report} />
            ))}
          </View>
        ),
      )}

      <View className="gap-6">
        <View className="gap-2">
          <Text className="font-label text-xs tracking-widest text-muted">NEXT</Text>
          <Text
            accessibilityRole="header"
            className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
          >
            {review.focus}
          </Text>
        </View>
        {next ? (
          <>
            {next.suggestions.map((suggestion, i) => {
              const challengeId = started[i];
              return (
                <View key={i} className="gap-5 border-t border-line pt-5">
                  <View className="gap-1.5">
                    <Text className="font-sans text-xl tracking-tight text-chalk">
                      {suggestion.name}
                    </Text>
                    <Text className="font-label text-xs tracking-widest text-muted">
                      {suggestion.days} DAYS ·{' '}
                      {next.profile.daysAWeek === 7
                        ? 'EVERY DAY'
                        : `${next.profile.daysAWeek} DAYS A WEEK`}
                    </Text>
                  </View>
                  <PlanLines suggestion={suggestion} />
                  <Text className="font-sans text-base leading-normal text-soft">
                    {suggestion.why}
                  </Text>
                  {challengeId ? (
                    <Started onOpen={() => onOpen(challengeId)} />
                  ) : (
                    <View className="flex-row gap-2">
                      <View className="flex-1">
                        <PrimaryButton
                          label="Start"
                          accessibilityLabel={`Start ${suggestion.name}`}
                          onPress={() => onStart(i)}
                        />
                      </View>
                      <TonalButton label="Change" onPress={() => onChange(i)} />
                    </View>
                  )}
                </View>
              );
            })}
            <View className="items-start">
              <TextButton label="Change my answers" start onPress={onAsk} />
            </View>
          </>
        ) : (
          <View className="gap-4">
            <Text className="font-sans text-base leading-normal text-soft">
              A few answers first, so they fit your weeks.
            </Text>
            <PrimaryButton label="Get next month's challenges" onPress={onAsk} />
          </View>
        )}
      </View>

      <View className="gap-2">
        <Text className="font-label text-xs tracking-widest text-muted">NOTED FOR NEXT TIME</Text>
        <Text className="font-sans text-base leading-normal text-soft">{review.remember}</Text>
      </View>

      <View className="items-start gap-1 border-t border-line pt-4">
        <Text className="font-sans text-sm text-muted">Written {writtenOn(report.writtenOn)}</Text>
        <TextButton label="Write a new review" icon="refresh" start onPress={onWrite} />
      </View>
    </Screen>
  );
}

function Line({
  line: { exercise, text, chart },
  report,
}: {
  line: Report['review']['stronger'][number];
  report: Report;
}) {
  const colors = useColors();
  const numbers = report.month.exercises.find((one) => one.exercise === exercise);
  return (
    <View className="gap-3 border-t border-line pt-4">
      <View className="flex-row items-center gap-4">
        <View style={[styles.tile, { borderColor: colors.line }]}>
          <ExerciseFigure exercise={exercise} size={30} />
        </View>
        <Text numberOfLines={1} className="shrink font-sans text-lg tracking-tight text-chalk">
          {capitalise(EXERCISES[exercise].name)}
        </Text>
      </View>
      <Text className="font-sans text-base leading-normal text-soft">{text}</Text>
      {numbers && <LineChart chart={chart} numbers={numbers} />}
    </View>
  );
}

function PlanLines({ suggestion }: { suggestion: Suggestion }) {
  const { label, rows } = planLines(suggestion);
  return (
    <View className="gap-3">
      <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
      {rows.map(({ exercise, name, amount, note }, i) => (
        <View key={i} className="flex-row items-center gap-4">
          <ExerciseFigure exercise={exercise} size={24} />
          <View className="flex-1 gap-0.5">
            <Text numberOfLines={1} className="font-sans text-base text-chalk">
              {name}
            </Text>
            {note && <Text className="font-label text-xs tracking-wider text-muted">{note}</Text>}
          </View>
          <Text className="font-label text-sm tracking-wider text-chalk">{amount}</Text>
        </View>
      ))}
    </View>
  );
}

function Started({ onOpen }: { onOpen: () => void }) {
  const colors = useColors();
  return (
    <View className="flex-row items-center justify-between">
      <View className="flex-row items-center gap-2">
        <Icon name="check" size={18} color={colors.mark} />
        <Text className="font-label text-xs tracking-widest text-mark">STARTED</Text>
      </View>
      <TextButton label="Open challenge" trailing="chevron_right" edge onPress={onOpen} />
    </View>
  );
}
