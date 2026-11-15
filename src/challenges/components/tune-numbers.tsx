import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { SchedulePreview } from './schedule-preview';
import { AmountInput } from './amount-input';
import type { Amount } from '@/challenges/draft';
import {
  dayChoices,
  flipDay,
  knobsOf,
  limitOf,
  withValue,
  rangeOf,
  tuned,
  valueOf,
  type Knob,
  type Values,
} from '@/challenges/tune';
import { Icon } from '@/components/icon';
import { Segments } from '@/components/segments';
import { ExerciseFigure } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { haptic } from '@/components/haptics';
import { EXERCISES } from '@/exercises/registry';
import { capitalise } from '@/lib/text';
import { useColors } from '@/components/colors';
import { MAX_DAYS, MAX_SETS, type Challenge, type ScheduledDay } from '@/workout/plan/plan';

const label = 'font-mono text-xs tracking-widest text-muted';

/** A knob's number as its tile says it: 10, 30S, ×3, 14 D. */
const caption = (knob: Knob, n: Amount) =>
  n === 'max'
    ? 'MAX'
    : knob.kind === 'seconds' || knob.kind === 'rest'
      ? `${n}S`
      : knob.kind === 'rounds'
        ? `×${n}`
        : knob.kind === 'days'
          ? `${n} D`
          : String(n);

const UNIT = {
  reps: 'CLEAN REPS',
  seconds: 'SECONDS',
  rest: 'REST SECONDS',
  rounds: 'ROUNDS',
  days: 'DAYS',
} as const;
const SPOKEN = {
  reps: 'reps',
  seconds: 'seconds',
  rest: 'seconds',
  rounds: 'rounds',
  days: 'days',
} as const;

/** What a knob is called, and the words beside its numeral. */
function names(knob: Knob, knobs: readonly Knob[], values: Values, scheduled = false) {
  const parts = Math.max(...knobs.map((k) => (k.kind === 'days' ? 0 : k.block + 1)));
  if (knob.kind === 'days') return { name: 'Days', note: 'DAY 1 IS TODAY' };
  if (knob.kind === 'rest') {
    return { name: parts > 1 ? `Rest in part ${knob.block + 1}` : 'Rest', note: 'BETWEEN EFFORTS' };
  }
  if (knob.kind === 'rounds') {
    const moves = knobs.flatMap((k) =>
      k.kind !== 'reps' && k.kind !== 'seconds' ? [] : k.block === knob.block ? [k.exercise] : [],
    );
    return parts > 1
      ? {
          name: `Rounds of part ${knob.block + 1}`,
          note: [...new Set(moves)].map((id) => EXERCISES[id].name.toUpperCase()).join(', '),
        }
      : { name: 'Rounds', note: 'THE WHOLE SESSION' };
  }
  const rounds = knobs.find((k) => k.kind === 'rounds' && k.block === knob.block);
  const roundCount = rounds ? valueOf(rounds, values) : 1;
  const many = typeof roundCount === 'number' && roundCount > 1;
  return {
    name: capitalise(EXERCISES[knob.exercise].name),
    note: many
      ? 'EACH ROUND'
      : (values.days ?? knobs.find((k) => k.kind === 'days')?.ours) === 1
        ? 'THIS SESSION'
        : scheduled
          ? 'TRAINING DAYS'
          : 'EVERY DAY',
  };
}

/**
 * A suggested challenge's numbers before you join it (design 28), until the builder makes your own: a
 * tile per number in session order, the picked one as the giant numeral on the M3 slider (days: the
 * segmented row), and Join. Only numbers change, never the shape. `onJoin` gets
 * the challenge with your numbers, or null when you kept ours.
 */
export function TuneNumbers({
  challenge,
  onJoin,
}: {
  challenge: Challenge;
  onJoin: (yours: Challenge | null) => void;
}) {
  const colors = useColors();
  const knobs = knobsOf(challenge);
  const [values, setValues] = useState<Values>({});
  // Your workout and rest days, as shown when last tapped; null keeps ours.
  const [pattern, setPattern] = useState<ScheduledDay[] | null>(null);
  const [reset, setReset] = useState(0);
  const [picked, setPicked] = useState(0);
  const knob = knobs[Math.min(picked, knobs.length - 1)];
  const value = valueOf(knob, values);
  const changed = pattern !== null || knobs.some((k) => valueOf(k, values) !== k.ours);
  const yours = tuned(challenge, values, pattern);
  const { name, note } = names(knob, knobs, values, !!challenge.schedule);
  const limit = limitOf(challenge, knob, values);
  const range = rangeOf(knob);
  const set = (n: Amount) => setValues((v) => withValue(challenge, v, knob, n));

  return (
    <Screen
      title="Your numbers"
      intro="Choose targets and recovery that let you keep good form. You can lower reps or rounds."
      footer={
        <PrimaryButton
          label={changed ? 'Join with these numbers' : 'Join'}
          onPress={() => onJoin(changed ? yours : null)}
        />
      }
    >
      <Stack.Screen
        options={{
          headerRight: changed
            ? () => (
                <TextButton
                  label="Reset"
                  color={colors.soft}
                  onPress={() => {
                    setValues({});
                    setPattern(null);
                    setReset((n) => n + 1);
                  }}
                  edge
                />
              )
            : undefined,
        }}
      />

      <SchedulePreview
        challenge={yours}
        onFlip={(day) => yours.schedule && setPattern(flipDay(challenge, yours.schedule, day))}
      />
      {challenge.schedule && (
        <Text className="font-sans text-sm text-muted">
          Changing days shortens this calendar or repeats its pattern.
        </Text>
      )}

      {/* Every number you can change, in session order; the picked one is the numeral below. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="-mx-6"
        contentContainerClassName="gap-2 px-6"
        accessibilityRole="tablist"
      >
        {knobs.map((k, i) => {
          const n = valueOf(k, values);
          const on = k.key === knob.key;
          const moved = n !== k.ours;
          return (
            <Pressable
              key={k.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${names(k, knobs, values, !!challenge.schedule).name}, ${n} ${SPOKEN[k.kind]}${
                moved ? `, suggested ${k.ours}` : ''
              }`}
              onPress={() => {
                if (!on) haptic('select');
                setPicked(i);
              }}
              className="w-15 items-center gap-2"
            >
              <View
                className="size-15 items-center justify-center rounded-2xl"
                style={{
                  borderWidth: on ? 1.5 : 1,
                  borderColor: on ? colors.soft : colors.line,
                  backgroundColor: on ? colors.surface : undefined,
                }}
              >
                {k.kind === 'reps' || k.kind === 'seconds' ? (
                  <ExerciseFigure exercise={k.exercise} size={30} />
                ) : (
                  <Icon
                    name={
                      k.kind === 'rounds'
                        ? 'repeat'
                        : k.kind === 'rest'
                          ? 'timer'
                          : 'calendar_today'
                    }
                    size={26}
                    color={colors.soft}
                  />
                )}
                {moved && (
                  <View className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-chalk" />
                )}
              </View>
              <Text
                className="font-mono text-xs tracking-widest"
                style={{ color: on ? colors.chalk : colors.muted }}
              >
                {caption(k, n)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View className="gap-3">
        <View className="flex-row items-baseline justify-between gap-3">
          <Text className="font-sans text-2xl tracking-tight text-chalk">{name}</Text>
          {(knob.kind === 'days' || knob.kind === 'rounds') && (
            <Text numberOfLines={1} className={`shrink ${label}`}>
              {note}
            </Text>
          )}
        </View>
        {knob.kind === 'days' ? (
          <>
            <AmountInput
              key={`${knob.key}:${reset}`}
              value={value}
              range={range}
              limit={limit}
              labels={['DAYS']}
              name={name}
              onChange={set}
            />
            <Segments choices={dayChoices(knob.ours)} value={value} onChange={set} />
          </>
        ) : (
          // Reset also clears typed text when the selected knob's saved amount is unchanged.
          <AmountInput
            key={`${knob.key}:${reset}`}
            value={value}
            range={{ ...range, max: Math.min(range.max, limit) }}
            limit={limit}
            max={(knob.kind === 'reps' || knob.kind === 'seconds') && !challenge.dailyTotal}
            labels={knob.kind === 'rounds' ? [UNIT[knob.kind]] : [UNIT[knob.kind], note]}
            name={name}
            onChange={set}
          />
        )}
        {value === limit && (
          <Text className="font-sans text-sm text-muted">
            {knob.kind === 'days'
              ? `Up to ${MAX_DAYS} days per challenge.`
              : `Up to ${MAX_SETS} sets per workout.`}
          </Text>
        )}
        <View className="h-12 flex-row items-center justify-between">
          <Text className={label}>SUGGESTED {knob.ours === 'max' ? 'MAX' : knob.ours}</Text>
          {value !== knob.ours && (
            <TextButton
              label={`Back to ${knob.ours === 'max' ? 'Max' : knob.ours}`}
              color={colors.soft}
              onPress={() => set(knob.ours)}
              edge
            />
          )}
        </View>
      </View>
    </Screen>
  );
}
