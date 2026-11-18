import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  canGrow,
  canTest,
  dailyTotalAllowed,
  differs,
  RANGE,
  setDailyTotal,
  setClimb,
  setClimbs,
  setGoal,
  setGrowing,
  setGrowthEnd,
  setTest,
  unitOf,
  type At,
  type Draft,
} from '@/challenges/builder';
import {
  climbEnd,
  growthBars,
  ladderTable,
  phoneWay,
  SHAPE_LABEL,
} from '@/challenges/builder-view';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { ExerciseFigure } from '@/components/illustrations';
import { Segments } from '@/components/segments';
import { SwitchRow } from '@/components/switch-row';
import { TonalButton } from '@/components/tonal-button';
import { EXERCISES } from '@/exercises/registry';
import { capitalise } from '@/lib/text';
import { MAX, type PartGoal } from '@/workout/plan/plan';
import { firstTrainingDay } from '@/workout/plan/schedule';

import { AmountInput } from './amount-input';

const mono = 'font-label text-xs tracking-widest text-muted';
const EACH = ['same', 'climbs'] as const;
const DAYS = ['steady', 'buildup'] as const;
/** Climb a rung: slider stops; a typed climb may go past them. */
const CLIMB_RANGE = {
  reps: { min: 1, max: 10, step: 1 },
  seconds: { min: 5, max: 60, step: 5 },
} as const;

/**
 * Design 25c: a row's page in the builder. Each round the same or climbing (a first rung and a climb), steady
 * or building up over the days, a test on the last day, a daily total when it's the whole challenge, swap
 * (the + page's exercises) and remove. The part sets the defaults; a row that differs is an exception.
 */
export function RowPage({
  draft,
  at,
  onChange,
  onSwap,
  kindLocked = false,
}: {
  draft: Draft;
  at: At;
  onChange: (next: (d: Draft) => Draft) => void;
  /** Opens the exercises to swap this row's for; null when the free limit keeps them. */
  onSwap: (() => void) | null;
  /** Same or Climbs is off where it would make the part a ladder or not (the free limit). */
  kindLocked?: boolean;
}) {
  const colors = useColors();
  const [end, setEnd] = useState<'from' | 'to'>('to');
  const part = draft.parts[at.part];
  const row = part?.steps[at.step];
  if (!part || !row || row.exercise === 'rest') return null;

  const { exercise, goal } = row;
  const unit = unitOf(exercise);
  const unitWord = unit === 'seconds' ? 'SECONDS' : 'REPS';
  const name = capitalise(EXERCISES[exercise].name);
  const ladder = part.ladder;
  const numeric = goal.type === 'max' ? null : goal;
  const climbing = numeric?.climb !== undefined ? numeric : null;
  const growing = numeric?.last !== undefined;
  const repeats = !!ladder || part.rounds > 1;
  const each = ladder
    ? 'RUNG'
    : part.steps.filter((s) => s.exercise !== 'rest').length > 1
      ? 'ROUND'
      : 'SET';
  const phone = ` · PHONE ${phoneWay(draft, at.part)}`;
  const where =
    draft.parts.length === 1 && part.steps.length === 1 && !repeats
      ? `THE WHOLE CHALLENGE${phone}`
      : `PART ${at.part + 1}${ladder ? ` · LADDER ${SHAPE_LABEL[ladder.shape]}` : ''}${phone}`;
  const goalTo = (next: PartGoal) => onChange((d) => setGoal(d, at, next));
  // Same or Climbs that would turn the part into a ladder, or out of one, is a kind change.
  const flips = (on: boolean) => !!setClimbs(draft, at, on).parts[at.part]?.ladder !== !!ladder;

  const exerciseIndex = part.steps.slice(0, at.step).filter((s) => s.exercise !== 'rest').length;
  const climbValues = climbing ? (ladderTable(draft, at.part)[exerciseIndex] ?? []) : [];

  const shown = numeric
    ? growing && end === 'to'
      ? (numeric.last ?? numeric.n)
      : numeric.n
    : 'max';
  // shortcut: resolves every day's session per render, fine to ~100 days; cache per draft if a long growing run stutters.
  const bars = growing ? growthBars(draft, at) : [];
  const peak = Math.max(1, ...bars.map((b) => (typeof b === 'number' ? b : 0)));
  // A growing number starts on the first training day (an imported calendar may open on a rest).
  const firstDay = firstTrainingDay(draft);
  const lastDay = climbEnd(draft, row.test === true);
  const which = climbing ? 'FIRST RUNG' : unit === 'seconds' ? 'SECONDS' : 'CLEAN REPS';

  return (
    <>
      <View className="gap-2">
        <View className="flex-row items-center gap-3.5">
          <View className="size-11 items-center justify-center rounded-xl border border-edge">
            <ExerciseFigure exercise={exercise} size={26} />
          </View>
          <Text className="flex-1 font-sans text-[22px] tracking-tight text-chalk">{name}</Text>
          <TonalButton
            label="Swap"
            icon="swap_horiz"
            disabled={!onSwap}
            onPress={() => onSwap?.()}
          />
        </View>
        {/* Under the row, full width: beside the Swap button it wrapped to three lines. */}
        <Text className={mono}>{where}</Text>
        {differs(draft, at) && (
          <Text className={mono} style={{ color: colors.mark }}>
            EXCEPTION · PART {at.part + 1} SETS OTHERWISE
          </Text>
        )}
      </View>

      {repeats && !draft.dailyTotal && (
        <View className="gap-2">
          <Text className={mono}>EACH {each}</Text>
          <Segments
            choices={EACH}
            value={climbing ? 'climbs' : 'same'}
            label={(k) => (k === 'climbs' ? 'Climbs' : 'Same')}
            disabled={kindLocked ? EACH.filter((k) => flips(k === 'climbs')) : []}
            onChange={(k) => onChange((d) => setClimbs(d, at, k === 'climbs'))}
          />
        </View>
      )}

      {/* Before the numbers it shapes: Build up adds its days right under the switch, which stays put. */}
      {(growing || canGrow(draft, at)) && (
        <View className="gap-2">
          <Text className={mono}>OVER THE DAYS</Text>
          <Segments
            choices={DAYS}
            value={growing ? 'buildup' : 'steady'}
            label={(k) => (k === 'buildup' ? 'Build up' : 'Steady')}
            onChange={(k) => {
              setEnd('to');
              onChange((d) => setGrowing(d, at, k === 'buildup'));
            }}
          />
          <Text className="font-sans text-sm leading-normal text-muted">
            {growing && numeric
              ? `${climbing ? 'The first rung' : 'Day ' + firstDay} starts at ${numeric.n}${climbing ? ` on day ${firstDay}` : ''} and reaches ${numeric.last} by day ${lastDay}.${climbing ? ' The climb stays.' : ''}`
              : 'The same numbers every day.'}
          </Text>
        </View>
      )}

      {growing && numeric && (
        <View className="flex-row gap-3">
          {(['from', 'to'] as const).map((side) => {
            const on = end === side;
            const day = side === 'from' ? firstDay : lastDay;
            const n = side === 'from' ? numeric.n : numeric.last;
            return (
              <Pressable
                key={side}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Day ${day}: ${n}`}
                onPress={() => {
                  if (on) return;
                  haptic('select');
                  setEnd(side);
                }}
                className="flex-1 gap-1 border-b-2 pb-2"
                style={{ borderColor: on ? colors.mark : colors.line }}
              >
                <Text
                  className="font-sans text-3xl font-extralight"
                  style={{ color: on ? colors.chalk : colors.faint }}
                >
                  {n}
                </Text>
                <Text className={mono}>{`DAY ${day}`}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <AmountInput
        value={shown}
        range={RANGE[unit]}
        max={!growing && !draft.dailyTotal && !climbing}
        labels={[
          which,
          growing
            ? `ON DAY ${end === 'from' ? firstDay : lastDay}`
            : draft.dailyTotal
              ? 'A DAY'
              : climbing
                ? unitWord
                : repeats
                  ? `EVERY ${each}`
                  : 'EVERY DAY',
        ]}
        name={`${name} ${climbing ? 'first rung ' : ''}${growing ? `on day ${end === 'from' ? firstDay : lastDay}` : 'each time'}`}
        onChange={(amount) => {
          if (amount === 'max') return goalTo(MAX);
          // A refused end (below day 1) stays as typed: no snap-back on the way to "80".
          if (growing) return onChange((d) => setGrowthEnd(d, at, end, amount));
          goalTo(numeric ? { ...numeric, n: amount } : { type: unit, n: amount });
        }}
      />

      {climbing && (
        <>
          <AmountInput
            value={climbing.climb ?? 1}
            range={CLIMB_RANGE[unit]}
            labels={['CLIMB A RUNG', unitWord]}
            name={`${name} climb a rung`}
            onChange={(amount) => {
              if (amount !== 'max') onChange((d) => setClimb(d, at, amount));
            }}
          />
          <View
            accessible
            accessibilityLabel={`${name} per rung: ${climbValues.join(', ')}`}
            className="gap-2.5"
          >
            <Text className={mono}>EVERY RUNG{growing ? ` ON DAY ${firstDay}` : ''}</Text>
            <View className="flex-row flex-wrap" style={{ gap: 6 }}>
              {climbValues.map((v, i) => (
                <Text key={i} className="min-w-7 font-label text-sm text-soft">
                  {v === 'max' ? 'MAX' : v}
                </Text>
              ))}
            </View>
            <Text className={mono} style={{ color: colors.chalk }}>
              {climbValues.reduce<number>((sum, v) => sum + (v === 'max' ? 0 : v), 0)} {unitWord} IN
              THE PART
            </Text>
          </View>
        </>
      )}

      {(dailyTotalAllowed(draft) || draft.dailyTotal) && (
        <SwitchRow
          label="Split across the day"
          note={
            draft.dailyTotal
              ? 'As many goes as you like before midnight; they add up.'
              : 'Off: the whole number in one go.'
          }
          value={draft.dailyTotal}
          onChange={(on) => onChange((d) => setDailyTotal(d, on))}
        />
      )}

      {/* A climbing exercise has no test day: Max would replace the climb. */}
      {!draft.dailyTotal && canTest(draft, at) && (
        <SwitchRow
          label="Last day: as many as you can"
          note={
            row.test
              ? 'The last training day is a test: no target, your count is the result.'
              : 'The last day has a target like every other day.'
          }
          value={row.test === true}
          onChange={(on) => onChange((d) => setTest(d, at, on))}
        />
      )}

      {growing && bars.length > 0 && (
        <View className="gap-2.5">
          <View
            accessible
            accessibilityLabel={`${name} a day from ${bars.find((b) => typeof b === 'number')} on day ${firstDay} to ${numeric?.last} on day ${lastDay}`}
            className="h-24 flex-row items-end border-b border-line"
            style={{ gap: bars.length > 60 ? 0 : bars.length > 30 ? 1 : 3 }}
          >
            {bars.map((bar, i) => (
              <View
                key={i}
                className="flex-1 rounded-sm"
                style={
                  bar === 'rest'
                    ? { height: 2, backgroundColor: colors.faint }
                    : bar === 'max'
                      ? {
                          height: 92,
                          borderWidth: 1,
                          borderStyle: 'dashed',
                          borderColor: colors.soft,
                        }
                      : {
                          height: Math.max(4, Math.round((bar / peak) * 92)),
                          backgroundColor: colors.chalk,
                          opacity: 0.25 + 0.6 * (bar / peak),
                        }
                }
              />
            ))}
          </View>
          <View className="flex-row justify-between">
            <Text className={mono}>DAY 1</Text>
            {row.test && (
              <Text className={mono} style={{ color: colors.chalk }}>
                TEST DAY {climbEnd(draft, false)}
              </Text>
            )}
            <Text className={mono}>DAY {draft.days}</Text>
          </View>
        </View>
      )}
    </>
  );
}
