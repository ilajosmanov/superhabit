import i18next, { t } from 'i18next';
import { planView, restLabel } from './plan-view';
import { SUGGESTED_CHALLENGES, SUGGESTED_GROUPS } from './suggested';
import { type ExerciseId } from '@/exercises/registry';
import { exerciseName } from '@/workout/exercise-words';
import { capitalise } from '@/lib/text';

import { expand, sessionOn, goalLabel, type Challenge } from '@/workout/plan/plan';
import { firstTrainingDay, scheduleLabel } from '@/workout/plan/schedule';

export type CatalogStep = { exercise: ExerciseId; name: string; goal: string };
export type CatalogEntry = {
  id: string;
  name: string;
  days: number;
  schedule?: string;
  workload?: { amount: number; unit: string };
  steps: readonly CatalogStep[];
  note?: string;
};

const entries = new WeakMap<Challenge, { language: string; entry: CatalogEntry }>();

export function toEntry(id: string, challenge: Challenge): CatalogEntry {
  const kept = entries.get(challenge);
  if (kept?.entry.id === id && kept.language === i18next.language) return kept.entry;
  const { name, days, schedule } = challenge;
  const session = sessionOn(challenge, firstTrainingDay(challenge));
  const steps: CatalogStep[] = [];
  const note: string[] = [];
  const preview = planView(challenge);
  for (const [i, block] of session.entries()) {
    let row = 0;
    if (block.rounds > 1) note.push(t('challenges:catalog.rounds', { count: block.rounds }));
    for (const { exercise, goal } of block.steps) {
      if (exercise === 'rest') {
        note.push(restLabel(goal));
        continue;
      }
      const authored = preview.parts[i].rows[row++].preview;
      const label = authored
        ? goal.type === 'reps'
          ? t('challenges:catalog.amountReps', { amount: authored.amount })
          : goal.type === 'seconds'
            ? t('challenges:catalog.amountSeconds', { amount: authored.amount })
            : authored.amount
        : goalLabel(goal);
      steps.push({
        exercise,
        name: capitalise(exerciseName(exercise)),
        goal: [label, authored?.note].filter(Boolean).join(' · '),
      });
    }
  }
  const sets = days === 1 ? expand(session).filter((step) => step.exercise !== 'rest') : [];
  const repsOnly = sets.every((step) => step.goal.type === 'reps');
  const amount = repsOnly
    ? sets.reduce((sum, step) => sum + (step.goal.type === 'reps' ? step.goal.n : 0), 0)
    : sets.length;
  const workload =
    sets.length > 0
      ? {
          amount,
          unit: repsOnly
            ? t('challenges:catalog.unitReps', { count: amount })
            : t('challenges:catalog.unitSets', { count: amount }),
        }
      : undefined;
  const entry = {
    id,
    name,
    days,
    ...(schedule && { schedule: scheduleLabel({ days, schedule }) }),
    ...(workload && { workload }),
    steps,
    ...(note.length > 0 && { note: [...new Set(note)].join(' · ') }),
  };
  entries.set(challenge, { language: i18next.language, entry });
  return entry;
}

export type Kind = 'all' | (typeof SUGGESTED_GROUPS)[number] | 'yours';
const KINDS: readonly Kind[] = ['all', ...SUGGESTED_GROUPS, 'yours'];
const groupOf = new Map<string, Kind>(SUGGESTED_CHALLENGES.map(({ id, group }) => [id, group]));
const kindOf = (entry: CatalogEntry): Kind => groupOf.get(entry.id) ?? 'yours';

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
