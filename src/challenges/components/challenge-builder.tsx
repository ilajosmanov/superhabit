import { usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import {
  addExercise,
  addPart,
  autoName,
  canRemove,
  canRemovePart,
  partPlacement,
  remove,
  removePart,
  sameAs,
  setName,
  setRestartOnMiss,
  swap,
  toChallenge,
  type At,
  type Draft,
  type Shape,
} from '@/challenges/builder';
import { useColors } from '@/components/colors';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { saveFailed } from '@/components/save-failed';
import { Screen } from '@/components/screen';
import { Sheet } from '@/components/sheet';
import { SwitchRow } from '@/components/switch-row';
import { TonalButton } from '@/components/tonal-button';
import { SETUP } from '@/exercises/exercise';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import type { Part } from '@/workout/plan/plan';
import type { Day } from '@/lib/day';

import { AddPage, type Adding } from './add-page';
import { CircuitButton } from './shape-picker';
import { BuilderDays } from './builder-days';
import { BuilderPart } from './builder-part';
import { BuilderRibbon } from './builder-ribbon';
import { NameField } from './name-field';
import { PageFooter } from './page-footer';
import { RestPage } from './rest-page';
import { RoundsPage } from './rounds-page';
import { RowPage } from './row-page';

/** The page the builder's one sheet shows; Done returns to `back`, else the sheet closes. */
type Page = (
  | { kind: 'row'; at: At }
  | { kind: 'rounds'; part: number; before?: Part }
  | { kind: 'rest'; at: At }
  | { kind: 'add'; adding: Adding }
) & { back?: Page };

/** Whether the page's part, row or rest is still in the draft (a remove can take it away). */
function shows(d: Draft, page: Page): boolean {
  if (page.kind === 'rounds') return d.parts[page.part] !== undefined;
  const at = page.kind === 'add' ? (page.adding.kind === 'swap' ? page.adding.at : null) : page.at;
  return !at || d.parts[at.part]?.steps[at.step] !== undefined;
}

/**
 * Design 25b: the challenge page you can edit. The name, the day set by set, the parts as cards (a row
 * opens its sheet, 25c; a part's rounds open 25d, where it can become a ladder; a + opens 25e), + Part,
 * the days and their calendar, the restart rule. `from` is day 1: today for a new challenge, the run's start when editing.
 */
export function ChallengeBuilder({
  initial,
  from,
  action,
  restLocked,
  onSave,
}: {
  initial: Draft;
  from: Day;
  action: string;
  restLocked?: boolean;
  /** Saves the draft and returns where to go next, or null when saving failed (the builder stays). */
  onSave: (draft: Draft) => (() => void) | null;
}) {
  const colors = useColors();
  const [draft, setDraft] = useState(initial);
  // One sheet for every page, so moving between pages never closes and reopens it.
  const [page, setPage] = useState<Page | null>(null);
  // A remove can take a page's part or row away: the page goes with it.
  if (page && !shows(draft, page)) setPage(null);
  const done = () => setPage(page?.back ?? null);
  // Back with unsaved changes asks first. Leaving (saved or discarded) turns the guard off in the same
  // handler, as the hook asks.
  const [leaving, setLeaving] = useState(false);
  // Saved once: the screen still takes taps while it slides away, and a second would write again.
  const saved = useRef(false);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const allowLeave = usePreventRemove(
    !leaving && !sameAs(draft, toChallenge(initial)),
    ({ repeat }) => setAsking(() => repeat),
  );

  /** A removal: the draft without it, then back to the rounds only while its part is still there. */
  const removing = (next: Draft, from: Page) => {
    setDraft(next);
    setPage(next.parts.length === draft.parts.length && from.back ? from.back : null);
  };
  const rowAt = (at: At) => draft.parts[at.part]?.steps[at.step];
  const nameAt = (at: At) => {
    const row = rowAt(at);
    return !row || row.exercise === 'rest' ? 'the rest' : EXERCISES[row.exercise].name;
  };
  /** What a page's foot holds: Done, after removing what it shows when that's allowed. */
  function footerOf(from: Page) {
    if (from.kind === 'add') {
      const { adding } = from;
      if (adding.kind === 'part')
        return adding.shape === 'circuit' ? (
          <CircuitButton
            picked={adding.picked ?? []}
            onBuild={(exercises) => addingPart('circuit', exercises)}
          />
        ) : undefined;
      const row = from.adding.kind === 'swap' ? rowAt(from.adding.at) : undefined;
      return row && row.exercise !== 'rest' ? (
        <TonalButton label={`Keep ${EXERCISES[row.exercise].name}`} wide onPress={done} />
      ) : undefined;
    }
    const remover =
      from.kind === 'rounds'
        ? canRemovePart(draft, from.part) && {
            label: `Remove part ${from.part + 1}`,
            onPress: () => removing(removePart(draft, from.part), from),
          }
        : canRemove(draft, from.at) && {
            label: `Remove ${nameAt(from.at)}`,
            onPress: () => removing(remove(draft, from.at), from),
          };
    return <PageFooter remove={remover || undefined} onDone={done} />;
  }

  /** An exercise from the + page: swapped in (back to its row), or added and its row opened to set its number. */
  const pick = (from: Extract<Page, { kind: 'add' }>, exercise: ExerciseId) => {
    const { adding } = from;
    if (adding.kind === 'swap') {
      setDraft((d) => swap(d, adding.at, exercise));
      return setPage(from.back ?? null);
    }
    if (adding.kind !== 'seam') return;
    const next = addExercise(draft, adding.seam, exercise);
    if (next === draft) return setPage(null);
    setDraft(next);
    setPage({ kind: 'row', at: { part: adding.seam.part, step: adding.seam.index } });
  };
  /** A new part from a shape card, opened on its rounds: how it repeats each day and over the days. */
  const addingPart = (shape: Shape, exercises: readonly [ExerciseId, ...ExerciseId[]]) => {
    const next = addPart(draft, shape, exercises);
    if (next === draft) return setPage(null);
    setDraft(next);
    setPage({ kind: 'rounds', part: draft.parts.length });
  };

  return (
    <Screen
      footer={
        <PrimaryButton
          label={action}
          onPress={() => {
            if (saved.current) return;
            const go = onSave(draft);
            if (!go) return saveFailed();
            saved.current = true;
            setLeaving(true);
            allowLeave();
            go();
          }}
        />
      }
    >
      <NameField
        name={draft.name}
        auto={autoName(draft)}
        onChange={(name) => setDraft((d) => setName(d, name))}
      />

      <BuilderRibbon draft={draft} onOpen={(at) => setPage({ kind: 'row', at })} />

      <View className="gap-3">
        {draft.parts.map((_, p) => {
          const placement = partPlacement(draft, p);
          const before = p > 0 ? partPlacement(draft, p - 1) : null;
          const moves = before !== null && placement !== 'moves' && before !== placement;
          return (
            <View key={p} className="gap-3">
              {moves && (
                <View className="flex-row items-center gap-3 px-1 py-2">
                  <Icon name="screen_rotation" size={20} color={colors.soft} />
                  <Text className="font-sans text-sm text-soft">
                    Then {SETUP[placement].place.toLowerCase()}
                  </Text>
                </View>
              )}
              <BuilderPart
                draft={draft}
                part={p}
                onRow={(at) => setPage({ kind: 'row', at })}
                onRest={(at) => setPage({ kind: 'rest', at })}
                onSeam={(seam) => setPage({ kind: 'add', adding: { kind: 'seam', seam } })}
                onRounds={(part) => setPage({ kind: 'rounds', part })}
              />
            </View>
          );
        })}
      </View>

      <TonalButton
        label="Part"
        icon="add"
        wide
        onPress={() => setPage({ kind: 'add', adding: { kind: 'part' } })}
      />

      <BuilderDays draft={draft} from={from} restLocked={restLocked} onChange={setDraft} />

      <SwitchRow
        label="Start over if I miss a day"
        note={
          draft.restartOnMiss
            ? 'A day below your goal sends you back to day 1.'
            : 'A missed day stays empty; the run goes on.'
        }
        value={draft.restartOnMiss}
        onChange={(on) => setDraft((d) => setRestartOnMiss(d, on))}
      />

      {asking && (
        <ConfirmDialog
          title="Discard your changes?"
          text="What you changed here isn't kept."
          action="Discard"
          cancel="Keep editing"
          onConfirm={() => {
            setLeaving(true);
            setAsking(null);
            asking();
          }}
          onCancel={() => setAsking(null)}
        />
      )}
      <Sheet
        open={page !== null && shows(draft, page)}
        onDismiss={() => setPage(null)}
        footer={page && footerOf(page)}
      >
        {page?.kind === 'row' && (
          <RowPage
            draft={draft}
            at={page.at}
            onChange={setDraft}
            onSwap={() =>
              setPage({ kind: 'add', adding: { kind: 'swap', at: page.at }, back: page })
            }
          />
        )}
        {page?.kind === 'rounds' && (
          <RoundsPage
            draft={draft}
            part={page.part}
            before={page.before}
            onChange={setDraft}
            onLadder={(before) => setPage({ ...page, before })}
            onRow={(at) => setPage({ kind: 'row', at, back: page })}
          />
        )}
        {page?.kind === 'rest' && <RestPage draft={draft} at={page.at} onChange={setDraft} />}
        {page?.kind === 'add' && (
          <AddPage
            draft={draft}
            adding={page.adding}
            onChange={setDraft}
            onExercise={(exercise) => pick(page, exercise)}
            onAdding={(adding) => setPage({ ...page, adding })}
            onPart={addingPart}
            onClose={done}
          />
        )}
      </Sheet>
    </Screen>
  );
}
