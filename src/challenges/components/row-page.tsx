import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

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
import { climbEnd, growthBars, ladderTable, phoneWay, shapeLabel } from '@/challenges/builder-view';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { ExerciseFigure } from '@/components/illustrations';
import { Segments } from '@/components/segments';
import { SwitchRow } from '@/components/switch-row';
import { TonalButton } from '@/components/tonal-button';
import { exerciseName } from '@/workout/exercise-words';
import { capitalise } from '@/lib/text';
import { MAX, type PartGoal } from '@/workout/plan/plan';
import { firstTrainingDay } from '@/workout/plan/schedule';

import { AmountInput } from './amount-input';

const mono = 'font-label text-xs tracking-widest text-muted';
const EACH = ['same', 'climbs'] as const;
const DAYS = ['steady', 'buildup'] as const;
const CLIMB_RANGE = {
  reps: { min: 1, max: 10, step: 1 },
  seconds: { min: 5, max: 60, step: 5 },
} as const;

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
  onSwap: (() => void) | null;
  kindLocked?: boolean;
}) {
  const colors = useColors();
  const { t } = useTranslation('challenges');
  const [end, setEnd] = useState<'from' | 'to'>('to');
  const part = draft.parts[at.part];
  const row = part?.steps[at.step];
  if (!part || !row || row.exercise === 'rest') return null;

  const { exercise, goal } = row;
  const unit = unitOf(exercise);
  const unitWord = unit === 'seconds' ? t('row.seconds') : t('row.reps');
  const name = capitalise(exerciseName(exercise));
  const ladder = part.ladder;
  const numeric = goal.type === 'max' ? null : goal;
  const climbing = numeric?.climb !== undefined ? numeric : null;
  const growing = numeric?.last !== undefined;
  const repeats = !!ladder || part.rounds > 1;
  const each = ladder
    ? t('row.rung')
    : part.steps.filter((s) => s.exercise !== 'rest').length > 1
      ? t('row.round')
      : t('row.set');
  const phone = t('row.phone', { way: phoneWay(draft, at.part) });
  const where =
    draft.parts.length === 1 && part.steps.length === 1 && !repeats
      ? t('row.whole', { phone })
      : ladder
        ? t('row.partLadder', { number: at.part + 1, shape: shapeLabel(ladder.shape), phone })
        : t('row.part', { number: at.part + 1, phone });
  const goalTo = (next: PartGoal) => onChange((d) => setGoal(d, at, next));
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
  const firstDay = firstTrainingDay(draft);
  const lastDay = climbEnd(draft, row.test === true);
  const which = climbing
    ? t('row.firstRung')
    : unit === 'seconds'
      ? t('row.seconds')
      : t('row.cleanReps');
  const atDay = end === 'from' ? firstDay : lastDay;

  return (
    <>
      <View className="gap-2">
        <View className="flex-row items-center gap-3.5">
          <View className="size-11 items-center justify-center rounded-xl border border-edge">
            <ExerciseFigure exercise={exercise} size={26} />
          </View>
          <Text className="flex-1 font-sans text-[22px] tracking-tight text-chalk">{name}</Text>
          <TonalButton
            label={t('row.swap')}
            icon="swap_horiz"
            disabled={!onSwap}
            onPress={() => onSwap?.()}
          />
        </View>
        <Text className={mono}>{where}</Text>
        {differs(draft, at) && (
          <Text className={mono} style={{ color: colors.mark }}>
            {t('row.exception', { number: at.part + 1 })}
          </Text>
        )}
      </View>

      {repeats && !draft.dailyTotal && (
        <View className="gap-2">
          <Text className={mono}>{t('row.each', { each })}</Text>
          <Segments
            choices={EACH}
            value={climbing ? 'climbs' : 'same'}
            label={(k) => (k === 'climbs' ? t('row.climbs') : t('row.same'))}
            disabled={kindLocked ? EACH.filter((k) => flips(k === 'climbs')) : []}
            onChange={(k) => onChange((d) => setClimbs(d, at, k === 'climbs'))}
          />
        </View>
      )}

      {(growing || canGrow(draft, at)) && (
        <View className="gap-2">
          <Text className={mono}>{t('row.overDays')}</Text>
          <Segments
            choices={DAYS}
            value={growing ? 'buildup' : 'steady'}
            label={(k) => (k === 'buildup' ? t('row.buildUp') : t('row.steady'))}
            onChange={(k) => {
              setEnd('to');
              onChange((d) => setGrowing(d, at, k === 'buildup'));
            }}
          />
          <Text className="font-sans text-sm leading-normal text-muted">
            {growing && numeric
              ? t(climbing ? 'row.growsRung' : 'row.growsDay', {
                  from: numeric.n,
                  to: numeric.last,
                  first: firstDay,
                  last: lastDay,
                })
              : t('row.sameEveryDay')}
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
                accessibilityLabel={t('row.dayValue', { day, value: n })}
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
                <Text className={mono}>{t('row.day', { day })}</Text>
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
            ? t('row.onDay', { day: atDay })
            : draft.dailyTotal
              ? t('row.aDay')
              : climbing
                ? unitWord
                : repeats
                  ? t('row.every', { each })
                  : t('row.everyDay'),
        ]}
        name={t(
          climbing
            ? growing
              ? 'row.nameFirstRungOnDay'
              : 'row.nameFirstRungEach'
            : growing
              ? 'row.nameOnDay'
              : 'row.nameEach',
          { name, day: atDay },
        )}
        onChange={(amount) => {
          if (amount === 'max') return goalTo(MAX);
          if (growing) return onChange((d) => setGrowthEnd(d, at, end, amount));
          goalTo(numeric ? { ...numeric, n: amount } : { type: unit, n: amount });
        }}
      />

      {climbing && (
        <>
          <AmountInput
            value={climbing.climb ?? 1}
            range={CLIMB_RANGE[unit]}
            labels={[t('row.climbARung'), unitWord]}
            name={t('row.nameClimb', { name })}
            onChange={(amount) => {
              if (amount !== 'max') onChange((d) => setClimb(d, at, amount));
            }}
          />
          <View
            accessible
            accessibilityLabel={t('row.perRung', { name, values: climbValues.join(', ') })}
            className="gap-2.5"
          >
            <Text className={mono}>
              {growing ? t('row.everyRungOnDay', { day: firstDay }) : t('row.everyRung')}
            </Text>
            <View className="flex-row flex-wrap" style={{ gap: 6 }}>
              {climbValues.map((v, i) => (
                <Text key={i} className="min-w-7 font-label text-sm text-soft">
                  {v === 'max' ? t('row.max') : v}
                </Text>
              ))}
            </View>
            <Text className={mono} style={{ color: colors.chalk }}>
              {t('row.inPart', {
                total: climbValues.reduce<number>((sum, v) => sum + (v === 'max' ? 0 : v), 0),
                unit: unitWord,
              })}
            </Text>
          </View>
        </>
      )}

      {(dailyTotalAllowed(draft) || draft.dailyTotal) && (
        <SwitchRow
          label={t('row.split')}
          note={draft.dailyTotal ? t('row.splitOn') : t('row.splitOff')}
          value={draft.dailyTotal}
          onChange={(on) => onChange((d) => setDailyTotal(d, on))}
        />
      )}

      {!draft.dailyTotal && canTest(draft, at) && (
        <SwitchRow
          label={t('row.lastDayMax')}
          note={row.test ? t('row.testOn') : t('row.testOff')}
          value={row.test === true}
          onChange={(on) => onChange((d) => setTest(d, at, on))}
        />
      )}

      {growing && bars.length > 0 && (
        <View className="gap-2.5">
          <View
            accessible
            accessibilityLabel={t('row.bars', {
              name,
              from: bars.find((b) => typeof b === 'number'),
              first: firstDay,
              to: numeric?.last,
              last: lastDay,
            })}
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
            <Text className={mono}>{t('row.day', { day: 1 })}</Text>
            {row.test && (
              <Text className={mono} style={{ color: colors.chalk }}>
                {t('row.testDay', { day: climbEnd(draft, false) })}
              </Text>
            )}
            <Text className={mono}>{t('row.day', { day: draft.days })}</Text>
          </View>
        </View>
      )}
    </>
  );
}
