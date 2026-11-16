import { challengeRows, runRows, versionRows } from './library';
import type { Library } from './library-view';
import { live, type Change, type Table } from '@/storage/changes';
import { readSets } from '@/workout/plan/logged-set';
import { setRows, setRowsOf, workoutRow, workoutRows } from '@/workout/store';

const TABLES: readonly Table[] = ['challenges', 'challengeVersions', 'runs', 'workouts', 'sets'];

/**
 * The library after `change`: only the tables it names are read again, and a change to one workout reads
 * that workout's row and sets alone, so a saved set never pays for every set. The rest keep their
 * identity, which is what the views' caches go by (`readVersion`).
 */
function read(was: Library | null, { tables, workoutId }: Change): Library {
  if (!was) {
    return {
      challenges: challengeRows().sync(),
      versions: versionRows().sync(),
      runs: runRows().sync(),
      workouts: workoutRows().sync(),
      sets: readSets(setRows().sync()),
    };
  }
  // Not one of the library's tables: the same snapshot, so nothing that reads it renders again.
  if (!tables.some((table) => TABLES.includes(table))) return was;
  return {
    challenges: tables.includes('challenges') ? challengeRows().sync() : was.challenges,
    versions: tables.includes('challengeVersions') ? withVersions(was.versions) : was.versions,
    runs: tables.includes('runs') ? runRows().sync() : was.runs,
    workouts: !tables.includes('workouts')
      ? was.workouts
      : workoutId === undefined
        ? workoutRows().sync()
        : withWorkout(was.workouts, workoutId),
    sets: !tables.includes('sets')
      ? was.sets
      : workoutId === undefined
        ? readSets(setRows().sync())
        : withSets(was.sets, workoutId),
  };
}

/** A version never changes once written: the ones already read keep their identity, and their parsed plan. */
function withVersions(versions: Library['versions']) {
  const read = new Map(versions.map((row) => [row.id, row]));
  return versionRows()
    .sync()
    .map((row) => read.get(row.id) ?? row);
}

/** `workouts` with one row read again: in its place, added at the end, or gone. */
function withWorkout(workouts: Library['workouts'], id: string) {
  const row = workoutRow(id).sync();
  if (!row) return workouts.filter((workout) => workout.id !== id);
  return workouts.some((workout) => workout.id === id)
    ? workouts.map((workout) => (workout.id === id ? row : workout))
    : [...workouts, row];
}

/** `sets` with one workout's sets read again. */
function withSets(sets: Library['sets'], workoutId: string) {
  const next = new Map(sets);
  const rows = readSets(setRowsOf(workoutId).all()).get(workoutId);
  if (rows) next.set(workoutId, rows);
  else next.delete(workoutId);
  return next;
}

/**
 * Your library in memory, for the screens (`LibraryProvider`): read whole once, then kept current by each
 * write as it commits, so a page opened right after a save has it on its first frame.
 */
export const librarySnapshot = live(read);
