import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  canGrow,
  canTest,
  climbEnd,
  dailyTotalAllowed,
  growthBars,
  ladderTable,
  phoneWay,
  RANGE,
  SHAPE_LABEL,
  setDailyTotal,
  setGoal,
  setFollow,
  setGrowing,
  setGrowthEnd,
  setTest,
  unitOf,
  type At,
  type Draft,
} from '@/challenges/builder';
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

const mono = 'font-mono text-xs tracking-widest text-muted';
const FOLLOWS = ['rung', 'opposite', 'fixed'] as const;
const FOLLOW_LABEL = { rung: 'Rung', opposite: 'Opposite', fixed: 'Fixed' } as const;

/**
 * Design 25c: a row's page in the builder. Its number (or, in a ladder, how it follows the rung),
 * whether it grows, a test on the last day, a daily total when it's the whole challenge, swap (the + page's
 * exercises) and remove.
 */
export function RowPage({
  draft,
  at,
  onChange,
  onSwap,
}: {
  draft: Draft;
  at: At;
  onChange: (next: (d: Draft) => Draft) => void;
  /** Opens the exercises to swap this row's for; null when the free limit keeps them. */
  onSwap: (() => void) | null;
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
  const follow = goal.type === 'rung' || goal.type === 'opposite' ? goal.type : 'fixed';
  const growing = (goal.type === 'reps' || goal.type === 'seconds') && goal.last !== undefined;
  const phone = ` · PHONE ${phoneWay(draft, at.part)}`;
  const where =
    draft.parts.length === 1 && part.steps.length === 1 && !ladder && part.rounds === 1
      ? `THE WHOLE CHALLENGE${phone}`
      : `PART ${at.part + 1}${ladder ? ` · LADDER ${SHAPE_LABEL[ladder.shape]}` : ''}${phone}`;
  const goalTo = (next: PartGoal) => onChange((d) => setGoal(d, at, next));
  const range = RANGE[unit];

  const climbs = ladder && (goal.type === 'rung' || goal.type === 'opposite') ? goal : null;
  const exerciseIndex = part.steps.slice(0, at.step).filter((s) => s.exercise !== 'rest').length;
  const climbValues = climbs ? (ladderTable(draft, at.part)[exerciseIndex] ?? []) : [];
  // One of ours may step by another number (×3): it stays a choice, so a tap can't lose it.
  const stepChoices = [
    ...new Set([
      ...(unit === 'seconds' ? [10, 20, 30] : [1, 2, 5]),
      ...(climbs ? [climbs.step] : []),
    ]),
  ].sort((a, b) => a - b);

  const fixed = goal.type === 'reps' || goal.type === 'seconds' ? goal : null;
  const shown = fixed ? (growing && end === 'to' ? (fixed.last ?? fixed.n) : fixed.n) : 'max';
  // shortcut: resolves every day's session per render, fine to ~100 days; cache per draft if a long growing run stutters.
  const bars = growing ? growthBars(draft, at) : [];
  const peak = Math.max(1, ...bars.map((b) => (typeof b === 'number' ? b : 0)));
  // A growing number starts on the first training day (an imported calendar may open on a rest).
  const firstDay = firstTrainingDay(draft);
  const lastDay = climbEnd(draft, row.test === true);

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
      </View>

      {ladder && (
        <View className="gap-2">
          <Text className={mono}>EACH RUNG</Text>
          <Segments
            // What the plan allows: reps always follow the rung; a hold may stay fixed while another row climbs.
            choices={FOLLOWS.filter((f) => f === follow || setFollow(draft, at, f) !== draft)}
            value={follow}
            label={(f) => FOLLOW_LABEL[f]}
            onChange={(f) => onChange((d) => setFollow(d, at, f))}
          />
        </View>
      )}

      {climbs ? (
        <>
          <View className="flex-row items-end justify-between border-b border-dashed border-edge pb-1">
            <Text className="-ml-1.5 font-sans text-9xl font-extralight leading-none ios:leading-[1.15] tracking-tighter text-chalk">
              ×{climbs.step}
            </Text>
            <Text className={`${mono} pb-4`}>{unitWord} A RUNG</Text>
          </View>
          <Segments
            choices={stepChoices}
            value={climbs.step}
            label={(step) => `×${step}`}
            onChange={(step) => goalTo({ type: climbs.type, step })}
          />
          <View
            accessible
            accessibilityLabel={`${name} per rung: ${climbValues.join(', ')}`}
            className="gap-2.5"
          >
            <Text className={mono}>EVERY RUNG</Text>
            <View className="flex-row flex-wrap" style={{ gap: 6 }}>
              {climbValues.map((v, i) => (
                <Text key={i} className="min-w-7 font-mono text-sm text-soft">
                  {v === 'max' ? 'MAX' : v}
                </Text>
              ))}
            </View>
            <Text className={mono} style={{ color: colors.chalk }}>
              {climbValues.reduce<number>((sum, v) => sum + (v === 'max' ? 0 : v), 0)} {unitWord} IN
              THE PART
            </Text>
          </View>
          <Text className="font-sans text-sm leading-normal text-muted">
            {follow === 'opposite'
              ? 'Most on the first rung, fewest at the top: the ladder climbs while this climbs down. The same every day.'
              : `The rung’s number times ${climbs.step}. The same every day: a rung number doesn’t grow.`}
          </Text>
        </>
      ) : (
        <>
          {growing && fixed && (
            <View className="flex-row gap-3">
              {(['from', 'to'] as const).map((which) => {
                const on = end === which;
                return (
                  <Pressable
                    key={which}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`Day ${which === 'from' ? firstDay : lastDay}: ${which === 'from' ? fixed.n : fixed.last}`}
                    onPress={() => {
                      if (on) return;
                      haptic('select');
                      setEnd(which);
                    }}
                    className="flex-1 gap-1 border-b-2 pb-2"
                    style={{ borderColor: on ? colors.mark : colors.line }}
                  >
                    <Text
                      className="font-sans text-3xl font-extralight"
                      style={{ color: on ? colors.chalk : colors.faint }}
                    >
                      {which === 'from' ? fixed.n : fixed.last}
                    </Text>
                    <Text className={mono}>{`DAY ${which === 'from' ? firstDay : lastDay}`}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <AmountInput
            value={shown}
            range={range}
            max={!growing && !draft.dailyTotal && !ladder}
            labels={[
              unit === 'seconds' ? 'SECONDS' : 'CLEAN REPS',
              growing
                ? end === 'from'
                  ? `ON DAY ${firstDay}`
                  : `ON DAY ${lastDay}`
                : draft.dailyTotal
                  ? 'A DAY'
                  : ladder
                    ? 'EVERY RUNG'
                    : 'EVERY DAY',
            ]}
            name={`${name} ${growing ? (end === 'from' ? `on day ${firstDay}` : `on day ${lastDay}`) : 'each time'}`}
            onChange={(amount) => {
              if (amount === 'max') return goalTo(MAX);
              // A refused end (below day 1) stays as typed: no snap-back on the way to "80".
              if (growing) return onChange((d) => setGrowthEnd(d, at, end, amount));
              goalTo({ type: unit, n: amount });
            }}
          />
          {canGrow(draft, at) && (
            <SwitchRow
              label="Grows every day"
              note={
                growing && fixed
                  ? `Day ${firstDay} starts at ${fixed.n}; day ${lastDay} reaches ${fixed.last}.`
                  : 'The same number every day.'
              }
              value={growing}
              onChange={(on) => {
                setEnd('to');
                onChange((d) => setGrowing(d, at, on));
              }}
            />
          )}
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

      {!ladder && !draft.dailyTotal && goal.type !== 'max' && canTest(draft, at) && (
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
            accessibilityLabel={`${name} a day from ${bars.find((b) => typeof b === 'number')} on day ${firstDay} to ${fixed?.last} on day ${lastDay}`}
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
