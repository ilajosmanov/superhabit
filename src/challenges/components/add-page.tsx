import { Pressable, Text, View } from 'react-native';

import {
  addRest,
  buildUpFits,
  exerciseChoices,
  restAllowed,
  splitAt,
  type At,
  type Draft,
  type Seam,
  type Shape,
} from '@/challenges/builder';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { Segments } from '@/components/segments';
import { EXERCISES, orientation, type ExerciseId } from '@/exercises/registry';
import { capitalise } from '@/lib/text';

import { ExerciseTile } from './exercise-tile';
import { RESTS } from './rest-page';
import { ExercisePicker, ShapeTiles } from './shape-picker';

const mono = 'font-mono text-xs tracking-widest text-muted';

/**
 * Where the exercise goes: a seam on a part's spine, in place of a row (a swap), or a new part: its shape,
 * then its exercises (a circuit's picked so far).
 */
export type Adding =
  | { kind: 'seam'; seam: Seam }
  | { kind: 'part'; shape?: Shape; picked?: readonly ExerciseId[] }
  | { kind: 'swap'; at: At };

/** Exercises in groups: those that keep the phone where it is, then those that move it. */
function Exercises({
  choices,
  onPick,
}: {
  choices: readonly ExerciseId[];
  onPick: (exercise: ExerciseId) => void;
}) {
  const colors = useColors();
  const first = choices[0] && EXERCISES[choices[0]].placement;
  const way = (e: ExerciseId) => orientation(EXERCISES[e].placement);
  // The phone stays for the first group; the others move it, grouped by which way it then stands.
  const others = choices.filter((e) => EXERCISES[e].placement !== first);
  const groups = [
    choices.filter((e) => EXERCISES[e].placement === first),
    others.filter((e) => way(e) === 'portrait'),
    others.filter((e) => way(e) === 'landscape'),
  ].filter((g) => g.length > 0);
  return (
    <>
      {groups.map((group, g) => {
        const sideways = orientation(EXERCISES[group[0]].placement) === 'landscape';
        const heading =
          g === 0
            ? `PHONE STAYS ${sideways ? 'SIDEWAYS' : 'UPRIGHT'}`
            : `PHONE MOVES ${sideways ? 'SIDEWAYS' : 'UPRIGHT'}`;
        return (
          <View key={g} className="gap-2">
            <View className="flex-row items-center gap-1.5">
              <Icon
                name={
                  g === 0
                    ? sideways
                      ? 'stay_current_landscape'
                      : 'stay_current_portrait'
                    : 'screen_rotation'
                }
                size={16}
                color={colors.muted}
              />
              <Text className={mono}>{heading}</Text>
            </View>
            <View className="flex-row flex-wrap" style={{ gap: 8 }}>
              {group.map((exercise) => (
                <ExerciseTile
                  key={exercise}
                  exercise={exercise}
                  dim={g !== 0}
                  onPress={() => onPick(exercise)}
                />
              ))}
            </View>
          </View>
        );
      })}
    </>
  );
}

/**
 * Design 25e: the + at a seam. A rest only where one is allowed, "New part from here", and the exercises,
 * those that keep the phone where it is first. The same page swaps a row's exercise (exercises only) and
 * adds a new part the way the welcome screen starts one: a shape card, then its exercises. A page of the
 * builder's one sheet.
 */
export function AddPage({
  draft,
  adding,
  onChange,
  onExercise,
  onAdding,
  onPart,
  onClose,
}: {
  draft: Draft;
  adding: Adding;
  onChange: (next: (d: Draft) => Draft) => void;
  onExercise: (exercise: ExerciseId) => void;
  /** A new part's shape or circuit picks changed. */
  onAdding: (adding: Adding) => void;
  onPart: (shape: Shape, exercises: readonly [ExerciseId, ...ExerciseId[]]) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const nameAt = (part: number, step: number) => {
    const row = draft.parts[part]?.steps[step];
    return !row
      ? ''
      : row.exercise === 'rest'
        ? 'the rest'
        : capitalise(EXERCISES[row.exercise].name);
  };

  if (adding.kind === 'swap') {
    const row = draft.parts[adding.at.part]?.steps[adding.at.step];
    if (!row || row.exercise === 'rest') return null;
    return (
      <>
        <View className="gap-1">
          <Text className="font-sans text-[22px] tracking-tight text-chalk">
            Swap {EXERCISES[row.exercise].name} for
          </Text>
          <Text className={mono}>KEEPS ITS NUMBER WHEN THE UNIT MATCHES</Text>
        </View>
        <Exercises
          choices={exerciseChoices(draft, { part: adding.at.part, index: adding.at.step }).filter(
            (e) => e !== row.exercise,
          )}
          onPick={onExercise}
        />
      </>
    );
  }

  if (adding.kind === 'part') {
    const { shape } = adding;
    const last = draft.parts.length - 1;
    if (!shape)
      return (
        <>
          <Text className="font-sans text-[22px] tracking-tight text-chalk">A new part</Text>
          <ShapeTiles
            onPick={(shape) => onAdding({ kind: 'part', shape, picked: [] })}
            except={buildUpFits(draft) ? undefined : 'buildup'}
          />
        </>
      );
    return (
      <ExercisePicker
        shape={shape}
        picked={adding.picked ?? []}
        choices={exerciseChoices(draft, { part: last, index: draft.parts[last].steps.length })}
        onPicked={(picked) => onAdding({ ...adding, picked })}
        onPick={(exercises) => onPart(shape, exercises)}
      />
    );
  }

  const { seam } = adding;
  const steps = draft.parts[seam.part]?.steps ?? [];
  const title =
    seam.index > 0 ? `Add after ${nameAt(seam.part, seam.index - 1)}` : 'Add at the start';
  const restOk = restAllowed(draft, seam);
  const split = splitAt(draft, seam);
  const rest = steps.slice(seam.index).find((s) => s.exercise !== 'rest');
  return (
    <>
      <View className="gap-1">
        <Text className="font-sans text-[22px] tracking-tight text-chalk">{title}</Text>
        <Text className={mono}>
          PART {seam.part + 1} · EVERY {draft.parts[seam.part]?.ladder ? 'RUNG' : 'ROUND'}
        </Text>
      </View>

      {restOk && (
        <View className="gap-2">
          <Text className={mono}>REST · SECONDS</Text>
          <Segments
            choices={RESTS}
            value={null}
            onChange={(s) => {
              onChange((d) => addRest(d, seam, s));
              onClose();
            }}
          />
        </View>
      )}

      {split !== draft && rest && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            onChange((d) => splitAt(d, seam));
            onClose();
          }}
          className="flex-row items-center gap-3.5 border-y border-line py-1.5"
        >
          <View className="w-11 items-center">
            <Icon name="call_split" size={22} color={colors.soft} />
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="font-sans text-base text-chalk">New part from here</Text>
            <Text className="font-sans text-sm text-muted">
              {capitalise(EXERCISES[rest.exercise].name)} and after become part {seam.part + 2}
            </Text>
          </View>
        </Pressable>
      )}

      <Exercises choices={exerciseChoices(draft, seam)} onPick={onExercise} />
    </>
  );
}
