import { StyleSheet, Text, View } from 'react-native';
import { t } from 'i18next';

import { Numeral } from './numeral';
import { isHold } from '@/challenges/hold';
import { numeralLabels, type PlanRow, type PlanView } from '@/challenges/plan-view';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { EXERCISES, orientation } from '@/exercises/registry';
import { exerciseName } from '@/workout/exercise-words';
import { capitalise } from '@/lib/text';
import { useColors } from '@/components/colors';
import type { Goal } from '@/workout/plan/plan';
import { setShare } from '@/workout/plan/results';

const plan = StyleSheet.create({
  fill: { overflow: 'hidden' },
  full: { height: '100%' },
  row: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderTopWidth: 1,
    paddingVertical: 12,
  },
  figure: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
  },
  middle: { flexGrow: 1, flexShrink: 1, flexBasis: '0%', gap: 8 },
  tally: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rounds: { flexGrow: 1, flexShrink: 1, flexBasis: '0%', flexDirection: 'row', gap: 4 },
  round: { flexGrow: 1, flexShrink: 1, flexBasis: '0%' },
  goal: { width: 96, flexShrink: 0, alignItems: 'flex-end', gap: 4 },
});

const amount = (goal: Goal) => (goal.type === 'max' ? t('challenges:session.max') : String(goal.n));

type DayDone = { done: readonly number[]; next: number };

export function SessionPlan({
  plan: { parts, single },
  days,
  day,
  scheduled = false,
}: {
  plan: PlanView;
  days: number;
  day?: DayDone;
  scheduled?: boolean;
}) {
  if (single) {
    const got = day?.done[0] ?? 0;
    const share = setShare(single.goal, got);
    const labels = numeralLabels(single, got, days, scheduled);
    const numeral =
      got === 0 ? (single.preview?.amount ?? amount(single.goal)) : String(Math.floor(got));
    return (
      <View className="gap-5">
        {single.move && <Move row={single} />}
        {single.preview ? (
          <View accessible accessibilityLabel={`${numeral} ${labels.join(' ')}`} className="gap-2">
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1}
              className="font-sans text-8xl font-extralight leading-numeral tracking-tighter text-chalk"
            >
              {numeral}
            </Text>
            <Text className="font-label text-xs tracking-widest text-muted">
              {labels.join(' · ')}
            </Text>
          </View>
        ) : (
          <Numeral n={numeral} labels={labels} met={share >= 1} />
        )}
        {day && <Fill share={share} height={6} />}
      </View>
    );
  }
  const starts = parts.map((_, i) =>
    parts.slice(0, i).reduce((sum, part) => sum + part.rounds * part.rows.length, 0),
  );
  return (
    <View className="gap-7">
      {parts.map(({ label, rounds, rows }, i) => {
        const set = (round: number, j: number) => starts[i] + round * rows.length + j;
        const next = day ? day.next - starts[i] : -1;
        const here = next >= 0 && next < rounds * rows.length;
        return (
          <View key={i}>
            {rows[0]?.move && <Move row={rows[0]} />}
            {(label !== '' || here) && (
              <View className="flex-row justify-between gap-4 pb-2.5">
                <Text className="flex-1 font-label text-xs tracking-widest text-muted">
                  {label}
                </Text>
                {here && rounds > 1 && (
                  <Text className="font-label text-xs tracking-widest text-mark">
                    {t('challenges:session.roundOf', {
                      round: Math.floor(next / rows.length) + 1,
                      rounds,
                    })}
                  </Text>
                )}
              </View>
            )}
            {rows.map((row, j) => (
              <View key={`${j}-${row.exercise}`}>
                {j > 0 && row.move && <Move row={row} />}
                <Row
                  row={row}
                  got={day && Array.from({ length: rounds }, (_, r) => day.done[set(r, j)])}
                  live={here && next % rows.length === j}
                />
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

export function Fill({ share, height }: { share: number; height: number }) {
  const colors = useColors();
  return (
    <View style={[plan.fill, { height, borderRadius: height / 2, backgroundColor: colors.line }]}>
      <View style={[plan.full, { width: `${share * 100}%`, backgroundColor: colors.accent }]} />
    </View>
  );
}

function Move({ row }: { row: PlanRow }) {
  const colors = useColors();
  const sideways = orientation(EXERCISES[row.exercise].placement) === 'landscape';
  return (
    <View className="flex-row items-center gap-3 pb-4">
      <Icon
        name={sideways ? 'stay_current_landscape' : 'stay_current_portrait'}
        size={20}
        color={colors.soft}
      />
      <Text className="font-sans text-sm text-soft">{row.move}</Text>
    </View>
  );
}

function Row({ row, got, live }: { row: PlanRow; got?: readonly number[]; live: boolean }) {
  const colors = useColors();
  const name = capitalise(exerciseName(row.exercise));
  const hold = isHold(row.exercise);
  const unit = hold ? t('challenges:session.sec') : t('challenges:session.reps');
  const preview =
    row.preview &&
    t(hold ? 'challenges:session.amountSeconds' : 'challenges:session.amountReps', {
      amount: row.preview.amount,
    });
  const goal = preview
    ? row.preview?.note
      ? t('challenges:session.withNote', { what: preview, note: row.preview.note })
      : preview
    : row.goal.type === 'max'
      ? hold
        ? t('challenges:session.asLong')
        : t('challenges:session.asMany')
      : t(hold ? 'challenges:session.seconds' : 'challenges:session.reps', { count: row.goal.n });
  const spoken = got && got.length > 1 ? t('challenges:session.aRound', { what: goal }) : goal;
  const total = Math.floor(got?.reduce((sum, n) => sum + n, 0) ?? 0);
  const tally =
    row.goal.type === 'max' ? String(total) : `${total}/${row.goal.n * (got?.length ?? 0)}`;
  return (
    <View
      accessible
      accessibilityLabel={[
        name,
        spoken,
        ...(got
          ? [
              t(hold ? 'challenges:session.doneSeconds' : 'challenges:session.doneReps', {
                count: total,
              }),
            ]
          : []),
        ...(live ? [t('challenges:session.upNext')] : []),
      ].join(', ')}
      style={[plan.row, { borderColor: colors.line }]}
    >
      <View
        style={[
          plan.figure,
          {
            borderColor: live ? colors.faint : colors.line,
            backgroundColor: live ? colors.surface : undefined,
          },
        ]}
      >
        <ExerciseFigure exercise={row.exercise} size={30} />
      </View>
      <View style={plan.middle}>
        <Text numberOfLines={1} className="font-sans text-lg tracking-tight text-chalk">
          {name}
        </Text>
        {got ? (
          <View style={plan.tally}>
            <View style={plan.rounds}>
              {got.map((n, r) => (
                <View key={r} style={plan.round}>
                  <Fill share={setShare(row.goal, n)} height={4} />
                </View>
              ))}
            </View>
            <Text className="font-label text-xs tracking-wider text-muted">{tally}</Text>
          </View>
        ) : (
          <Text className="font-label text-xs tracking-widest text-muted">
            {row.preview?.note ??
              (hold ? t('challenges:session.timedHold') : t('challenges:session.cleanReps'))}
          </Text>
        )}
      </View>
      <View style={plan.goal}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          className="w-full text-right font-sans text-5xl font-extralight leading-numeral tracking-tighter text-chalk"
        >
          {row.preview?.amount ?? amount(row.goal)}
        </Text>
        <Text className="font-label text-xs tracking-widest text-muted">{unit}</Text>
      </View>
    </View>
  );
}
