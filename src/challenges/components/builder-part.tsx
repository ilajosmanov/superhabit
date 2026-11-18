import { Pressable, Text, View } from 'react-native';

import { defaultsOf, differs, type At, type Draft, type Seam } from '@/challenges/builder';
import { climbEnd, partPlacement, phoneWay, SHAPE_LABEL } from '@/challenges/builder-view';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { EXERCISES, orientation } from '@/exercises/registry';
import { capitalise } from '@/lib/text';
import type { PartExercise } from '@/workout/plan/plan';
import { rungCount } from '@/workout/plan/resolve';

const mono = 'font-label text-xs tracking-widest text-muted';

/**
 * A row's number as its part shows it (a climbing row's first rung, its climb under it), and a note under
 * the name: growth, a test, and whether it differs from the part.
 */
function goalOf({ exercise, goal, test }: PartExercise, draft: Draft, exception: boolean) {
  const unit = EXERCISES[exercise].kind === 'hold' ? 'SECONDS' : 'REPS';
  const tags = [test ? 'LAST DAY: MAX' : null, exception ? 'EXCEPTION' : null];
  const note = (...more: (string | null)[]) =>
    [...more, ...tags].filter(Boolean).join(' · ') || null;
  if (goal.type === 'max') return { big: 'Max', unit, note: note() };
  const grows =
    goal.last !== undefined ? `${goal.last} BY DAY ${climbEnd(draft, test === true)}` : null;
  return {
    big: String(goal.n),
    unit: goal.climb === undefined ? unit : `+${goal.climb} A RUNG`,
    note: note(grows),
  };
}

/** The + on the spine between two items (design 25e): what can go here. */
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
      // 48 to touch, the 22 knob centred: hitSlop would reach outside the row's wrapper, where Android drops it.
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

/**
 * Design 25b's part card: its header (where the phone stands, its rounds or ladder), then its rows on a
 * spine, rests on the spine where they are, a + at every seam.
 */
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
  /** Null: the + knobs are off (the free limit). */
  onSeam: ((seam: Seam) => void) | null;
  onRounds: (part: number) => void;
}) {
  const colors = useColors();
  const part = draft.parts[p];
  const placement = partPlacement(draft, p);
  const sideways = placement !== 'moves' && orientation(placement) === 'landscape';
  // A ladder shows the rungs it does (up and down: both ways), like the ribbon's sets. In the welcome cards'
  // words, one exercise repeats as sets and several as a circuit's rounds.
  const repeats = part.ladder ? rungCount(part.ladder) : part.rounds;
  const several = part.steps.filter((s) => s.exercise !== 'rest').length > 1;
  const each = part.ladder ? 'RUNG' : several ? 'ROUND' : 'SET';
  const word = `${each}${repeats === 1 ? '' : 'S'}`;
  const steps = part.steps;
  const nameOf = (i: number) => {
    const row = steps[i];
    return row.exercise === 'rest' ? 'the rest' : EXERCISES[row.exercise].name;
  };
  return (
    <View className="rounded-3xl bg-surface px-4 pb-5 pt-1">
      <View className="min-h-16 flex-row items-center justify-between gap-3 py-2">
        <View className="flex-1 gap-1.5">
          <Text className={mono} style={{ color: colors.chalk }}>
            PART {p + 1}
            {defaultsOf(part).grows ? ' · BUILD UP' : ''}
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
          accessibilityLabel={`${part.ladder ? `Ladder ${SHAPE_LABEL[part.ladder.shape].toLowerCase()}, ${repeats} rungs` : `${repeats} ${word.toLowerCase()}`}. Change`}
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
        label={`Add before ${nameOf(0)}`}
        onPress={onSeam ? () => onSeam({ part: p, index: 0 }) : undefined}
      />
      {steps.map((row, i) => {
        const at = { part: p, step: i };
        const seam = (
          <SeamKnob
            label={`Add after ${nameOf(i)}`}
            onPress={onSeam ? () => onSeam({ part: p, index: i + 1 }) : undefined}
          />
        );
        if (row.exercise === 'rest') {
          const between = i === steps.length - 1 && (part.ladder || part.rounds > 1);
          const secs = row.goal.type === 'seconds' ? row.goal.n : 0;
          return (
            // Keyed by kind: a rest added or removed shifts the rows, and a row must not become a rest in place.
            <View key={`rest-${i}`}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Rest ${secs} seconds${between ? ` between ${each.toLowerCase()}s` : ''}. Change`}
                // The rest between rounds belongs to the rounds, set with them (one control owns it).
                onPress={() => (between ? onRounds(p) : onRest(at))}
                className="min-h-[52px] flex-row items-center gap-3.5"
              >
                <View className="w-[52px] self-stretch">
                  {/* style, not className: Tailwind's border style is a CSS variable, and react-native-css
                      remounts a view whose class list gains or loses one. */}
                  <View
                    className="absolute bottom-0 left-[25px] top-0"
                    style={{ borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.faint }}
                  />
                </View>
                <View className="flex-1 gap-1">
                  <Text className="font-sans text-[15px] text-soft">Rest</Text>
                  {between && <Text className={mono}>BETWEEN {each}S</Text>}
                </View>
                {/* A chip, so it reads as something to tap; its right edge lines up with the rows' numbers. */}
                <View
                  className="h-9 flex-row items-center gap-1.5 rounded-full border px-3"
                  style={{ borderColor: colors.edge, backgroundColor: colors.line }}
                >
                  <Icon name="schedule" size={16} color={colors.soft} />
                  <Text className="font-sans text-[15px] text-chalk">{secs}s</Text>
                </View>
              </Pressable>
              {seam}
            </View>
          );
        }
        const { big, unit, note } = goalOf(row, draft, differs(draft, at));
        const name = capitalise(EXERCISES[row.exercise].name);
        return (
          <View key={`set-${i}`}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${name}, ${big} ${unit.toLowerCase()}${note ? `, ${note.toLowerCase()}` : ''}. Edit`}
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
              {/* The cue that the row opens its page. */}
              <Icon name="chevron_right" size={20} color={colors.muted} />
            </Pressable>
            {seam}
          </View>
        );
      })}
    </View>
  );
}
