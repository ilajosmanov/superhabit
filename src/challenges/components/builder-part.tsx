import { Pressable, Text, View } from 'react-native';
import { t } from 'i18next';

import { defaultsOf, differs, type At, type Draft, type Seam } from '@/challenges/builder';
import { climbEnd, partPlacement, phoneWay, shapeLabel } from '@/challenges/builder-view';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { EXERCISES, orientation } from '@/exercises/registry';
import { exerciseName } from '@/workout/exercise-words';
import { capitalise } from '@/lib/text';
import type { PartExercise } from '@/workout/plan/plan';
import { rungCount } from '@/workout/plan/resolve';

const mono = 'font-label text-xs tracking-widest text-muted';

function goalOf({ exercise, goal, test }: PartExercise, draft: Draft, exception: boolean) {
  const unit =
    EXERCISES[exercise].kind === 'hold' ? t('challenges:part.seconds') : t('challenges:part.reps');
  const tags = [
    test ? t('challenges:part.lastDayMax') : null,
    exception ? t('challenges:part.exception') : null,
  ];
  const note = (...more: (string | null)[]) =>
    [...more, ...tags].filter(Boolean).join(' · ') || null;
  if (goal.type === 'max') return { big: t('challenges:part.max'), unit, note: note() };
  const grows =
    goal.last !== undefined
      ? t('challenges:part.growsBy', { to: goal.last, day: climbEnd(draft, test === true) })
      : null;
  return {
    big: String(goal.n),
    unit: goal.climb === undefined ? unit : t('challenges:part.climb', { climb: goal.climb }),
    note: note(grows),
  };
}

function SeamKnob({ label, onPress }: { label: string; onPress?: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={{ opacity: onPress ? 1 : 0.4 }}
      className="h-12 w-[52px] items-center justify-center"
    >
      <View className="absolute bottom-0 left-[25px] top-0 w-px bg-line" />
      <View
        className="size-[22px] items-center justify-center rounded-full border"
        style={{ borderColor: colors.edge, backgroundColor: colors.surface }}
      >
        <Icon name="add" size={16} color={colors.muted} />
      </View>
    </Pressable>
  );
}

export function BuilderPart({
  draft,
  part: p,
  onRow,
  onRest,
  onSeam,
  onRounds,
}: {
  draft: Draft;
  part: number;
  onRow: (at: At) => void;
  onRest: (at: At) => void;
  onSeam: ((seam: Seam) => void) | null;
  onRounds: (part: number) => void;
}) {
  const colors = useColors();
  const part = draft.parts[p];
  const placement = partPlacement(draft, p);
  const sideways = placement !== 'moves' && orientation(placement) === 'landscape';
  const repeats = part.ladder ? rungCount(part.ladder) : part.rounds;
  const several = part.steps.filter((s) => s.exercise !== 'rest').length > 1;
  const each = part.ladder ? 'rung' : several ? 'round' : 'set';
  const word = t(`challenges:part.repeats.${each}`, { count: repeats });
  const steps = part.steps;
  const nameOf = (i: number) => {
    const row = steps[i];
    return row.exercise === 'rest' ? t('challenges:part.theRest') : exerciseName(row.exercise);
  };
  return (
    <View className="rounded-3xl bg-surface px-4 pb-5 pt-1">
      <View className="min-h-16 flex-row items-center justify-between gap-3 py-2">
        <View className="flex-1 gap-1.5">
          <Text className={mono} style={{ color: colors.chalk }}>
            {defaultsOf(part).grows
              ? t('challenges:part.titleBuildUp', { number: p + 1 })
              : t('challenges:part.title', { number: p + 1 })}
          </Text>
          <View className="flex-row items-center gap-1.5">
            <Icon
              name={
                placement === 'moves'
                  ? 'screen_rotation'
                  : sideways
                    ? 'stay_current_landscape'
                    : 'stay_current_portrait'
              }
              size={16}
              color={colors.muted}
            />
            <Text className={`${mono} flex-1`}>{phoneWay(draft, p)}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            part.ladder
              ? t('challenges:part.ladderLabel', {
                  shape: shapeLabel(part.ladder.shape).toLowerCase(),
                  count: repeats,
                })
              : t('challenges:part.repeatsLabel', { count: repeats, word: word.toLowerCase() })
          }
          onPress={() => onRounds(p)}
          className="h-12 flex-row items-center gap-2 pl-2"
        >
          <Icon name={part.ladder ? 'stairs' : 'repeat'} size={20} color={colors.muted} />
          <Text className="font-sans text-4xl font-extralight leading-none tracking-tighter text-chalk">
            {repeats}
          </Text>
          <Text className={mono}>{word}</Text>
          <Icon name="chevron_right" size={20} color={colors.muted} />
        </Pressable>
      </View>

      <SeamKnob
        label={t('challenges:part.addBefore', { name: nameOf(0) })}
        onPress={onSeam ? () => onSeam({ part: p, index: 0 }) : undefined}
      />
      {steps.map((row, i) => {
        const at = { part: p, step: i };
        const seam = (
          <SeamKnob
            label={t('challenges:part.addAfter', { name: nameOf(i) })}
            onPress={onSeam ? () => onSeam({ part: p, index: i + 1 }) : undefined}
          />
        );
        if (row.exercise === 'rest') {
          const between = i === steps.length - 1 && (part.ladder || part.rounds > 1);
          const secs = row.goal.type === 'seconds' ? row.goal.n : 0;
          return (
            <View key={`rest-${i}`}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  between
                    ? t('challenges:part.restBetweenLabel', {
                        count: secs,
                        units: t(`challenges:rounds.units.${each}`).toLowerCase(),
                      })
                    : t('challenges:part.restLabel', { count: secs })
                }
                onPress={() => (between ? onRounds(p) : onRest(at))}
                className="min-h-[52px] flex-row items-center gap-3.5"
              >
                <View className="w-[52px] self-stretch">
                  <View
                    className="absolute bottom-0 left-[25px] top-0"
                    style={{ borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.faint }}
                  />
                </View>
                <View className="flex-1 gap-1">
                  <Text className="font-sans text-[15px] text-soft">
                    {t('challenges:part.rest')}
                  </Text>
                  {between && (
                    <Text className={mono}>{t(`challenges:rounds.restBetween.${each}`)}</Text>
                  )}
                </View>
                <View
                  className="h-9 flex-row items-center gap-1.5 rounded-full border px-3"
                  style={{ borderColor: colors.edge, backgroundColor: colors.line }}
                >
                  <Icon name="schedule" size={16} color={colors.soft} />
                  <Text className="font-sans text-[15px] text-chalk">
                    {t('challenges:part.restSeconds', { count: secs })}
                  </Text>
                </View>
              </Pressable>
              {seam}
            </View>
          );
        }
        const { big, unit, note } = goalOf(row, draft, differs(draft, at));
        const name = capitalise(exerciseName(row.exercise));
        return (
          <View key={`set-${i}`}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                note
                  ? t('challenges:part.rowLabelNote', {
                      name,
                      amount: big,
                      unit: unit.toLowerCase(),
                      note: note.toLowerCase(),
                    })
                  : t('challenges:part.rowLabel', { name, amount: big, unit: unit.toLowerCase() })
              }
              onPress={() => onRow(at)}
              className="min-h-[76px] flex-row items-center gap-3.5"
            >
              <View className="w-[52px] items-center justify-center self-stretch">
                <View className="absolute bottom-0 left-[25px] top-0 w-px bg-line" />
                <View
                  className="size-[52px] items-center justify-center rounded-[14px] border"
                  style={{ borderColor: colors.edge, backgroundColor: colors.surface }}
                >
                  <ExerciseFigure exercise={row.exercise} size={30} />
                </View>
              </View>
              <View className="min-w-0 flex-1 gap-1.5">
                <Text className="font-sans text-lg tracking-tight text-chalk">{name}</Text>
                {note && (
                  <View className="flex-row items-center gap-1.5">
                    {row.goal.type !== 'max' &&
                      'last' in row.goal &&
                      row.goal.last !== undefined && (
                        <Icon name="trending_up" size={16} color={colors.soft} />
                      )}
                    <Text className={mono} style={{ color: colors.soft }}>
                      {note}
                    </Text>
                  </View>
                )}
              </View>
              <View className="items-end gap-1">
                <Text className="font-sans text-[40px] font-extralight leading-none tracking-tighter text-chalk">
                  {big}
                </Text>
                <Text className={mono}>{unit}</Text>
              </View>
              <Icon name="chevron_right" size={20} color={colors.muted} />
            </Pressable>
            {seam}
          </View>
        );
      })}
    </View>
  );
}
