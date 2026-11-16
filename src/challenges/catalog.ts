import { planView, restLabel } from './plan-view';
import { SUGGESTED_CHALLENGES, SUGGESTED_GROUPS } from './suggested';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { capitalise } from '@/lib/text';

import { expand, sessionOn, goalLabel, type Challenge } from '@/workout/plan/plan';
import { firstTrainingDay, scheduleLabel } from '@/workout/plan/schedule';

/** One line on a challenge card: the step's goal in its own unit ("×25", "60S", "MAX"). */
export type CatalogStep = { exercise: ExerciseId; name: string; goal: string };
export type CatalogEntry = {
  /** The route id: a suggested challenge or one you made. */
  id: string;
  name: string;
  days: number;
  schedule?: string;
  /** One-off cards lead with their workload instead of a bare 1 DAY. */
  workload?: { amount: number; unit: string };
  steps: readonly CatalogStep[];
  /** Rounds and rest: not steps you do, so one label under the lines. */
  note?: string;
};

const entries = new WeakMap<Challenge, CatalogEntry>();

/** A challenge as its card shows it: each exercise step once, rounds and rest folded into the note. */
export function toEntry(id: string, challenge: Challenge): CatalogEntry {
  const kept = entries.get(challenge);
  if (kept?.id === id) return kept;
  const { name, days, schedule } = challenge;
  const session = sessionOn(challenge, firstTrainingDay(challenge));
  const steps: CatalogStep[] = [];
  const note: string[] = [];
  const preview = planView(challenge);
  for (const [i, block] of session.entries()) {
    let row = 0;
    if (block.rounds > 1) note.push(`${block.rounds} ROUNDS`);
    for (const { exercise, goal } of block.steps) {
      if (exercise === 'rest') {
        note.push(restLabel(goal));
        continue;
      }
      const authored = preview.parts[i].rows[row++].preview;
      const label = authored
        ? `${goal.type === 'reps' ? '×' : ''}${authored.amount}${goal.type === 'seconds' ? 'S' : ''}`
        : goalLabel(goal);
      steps.push({
        exercise,
        name: capitalise(EXERCISES[exercise].name),
        goal: [label, authored?.note].filter(Boolean).join(' · '),
      });
    }
  }
  const sets = days === 1 ? expand(session).filter((step) => step.exercise !== 'rest') : [];
  const repsOnly = sets.every((step) => step.goal.type === 'reps');
  const workload =
    sets.length > 0
      ? {
          amount: repsOnly
            ? sets.reduce((sum, step) => sum + (step.goal.type === 'reps' ? step.goal.n : 0), 0)
            : sets.length,
          unit: repsOnly ? 'REPS' : sets.length === 1 ? 'SET' : 'SETS',
        }
      : undefined;
  const entry = {
    id,
    name,
    days,
    ...(schedule && { schedule: scheduleLabel({ days, schedule }) }),
    ...(workload && { workload }),
    steps,
    // A ladder rests after every rung; the note says so once.
    ...(note.length > 0 && { note: [...new Set(note)].join(' · ') }),
  };
  entries.set(challenge, entry);
  return entry;
}

/** A filter chip over the catalog: everything, one of our groups, or the ones you made. */
export type Kind = 'all' | (typeof SUGGESTED_GROUPS)[number] | 'yours';
const KINDS: readonly Kind[] = ['all', ...SUGGESTED_GROUPS, 'yours'];
const groupOf = new Map<string, Kind>(SUGGESTED_CHALLENGES.map(({ id, group }) => [id, group]));
const kindOf = (entry: CatalogEntry): Kind => groupOf.get(entry.id) ?? 'yours';

/**
 * The catalog under its chips: every entry in chip order (ours by group, then yours), each chip's
 * count, and which chip shows. Our groups keep their chip at 0 (you joined them all); Made by you
 * appears once you have one. A picked chip that emptied shows All.
 */
export function filterCatalog(entries: readonly CatalogEntry[], picked: Kind) {
  const chips = KINDS.map((kind) => ({
    kind,
    count: kind === 'all' ? entries.length : entries.filter((e) => kindOf(e) === kind).length,
  })).filter(({ kind, count }) => kind !== 'yours' || count > 0);
  const order = [...entries].sort((a, b) => KINDS.indexOf(kindOf(a)) - KINDS.indexOf(kindOf(b)));
  const shown: Kind = chips.some(({ kind, count }) => kind === picked && count > 0)
    ? picked
    : 'all';
  return {
    chips,
    shown,
    order: order.map((entry) => ({ entry, on: shown === 'all' || kindOf(entry) === shown })),
  };
}
