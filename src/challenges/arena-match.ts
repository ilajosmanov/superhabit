import type { Day } from '@/lib/day';
import { equal } from '@/lib/equal';
import { readChallengePlan, type Challenge } from '@/workout/plan/plan';

import type { Library, Yours } from './library-view';
import type { RunView } from './run-view';

const workoutOf = (parts: Challenge['parts']) =>
  parts.map((part) => {
    const { defaults: _defaults, ...workout } = part;
    return workout;
  });

export function sameWorkout(version: Library['versions'][number], challenge: Challenge) {
  const plan = readChallengePlan(version.plan, version.days, version.dailyTotal);
  return (
    !!plan &&
    version.days === challenge.days &&
    version.dailyTotal === challenge.dailyTotal &&
    equal(workoutOf(plan.parts), workoutOf(challenge.parts)) &&
    equal(plan.schedule ?? null, challenge.schedule ?? null)
  );
}

export function arenaPick<T extends { id: string }>(
  same: readonly T[],
  picked: string | undefined,
  going: (challengeId: string) => boolean,
  trained: (challengeId: string) => Day,
): T | undefined {
  return (
    same.find(({ id }) => id === picked) ??
    same.find(({ id }) => going(id)) ??
    same.reduce<T | undefined>(
      (best, one) => (!best || trained(one.id) > trained(best.id) ? one : best),
      undefined,
    )
  );
}

export function playedOn(
  library: Library,
  running: readonly Yours[],
  challenge: Challenge,
  today: Day,
  picked?: string,
): string | null {
  const same = library.challenges
    .filter((row) => {
      const current = library.versions.find(({ id }) => id === row.currentVersionId);
      return row.retiredAt === null && !!current && sameWorkout(current, challenge);
    })
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const going = (challengeId: string) =>
    running.some(
      (one) =>
        one.challengeId === challengeId &&
        one.arenaId === null &&
        !(one.challenge && one.run.startsIn),
    );
  const trained = (challengeId: string) =>
    library.runs.reduce(
      (last, run) =>
        run.challengeId === challengeId && run.startedOn <= today && run.startedOn > last
          ? run.startedOn
          : last,
      '',
    );
  return arenaPick(same, picked, going, trained)?.id ?? null;
}

export function soloRun(running: readonly Yours[], challengeId: string | null): RunView | null {
  const one = running.find((entry) => entry.challengeId === challengeId && entry.arenaId === null);
  return one?.challenge ? one.run : null;
}

export const trainedOn = (library: Library, run: RunView | null) =>
  !!run && library.workouts.some(({ runId }) => runId === run.id);
