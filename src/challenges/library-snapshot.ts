import { challengeRows, runRows, versionRows } from './library';
import type { Library } from './library-view';
import { live, type Change, type Table } from '@/storage/changes';
import { readSets } from '@/workout/plan/logged-set';
import { setRows, setRowsOf, workoutRow, workoutRows } from '@/workout/store';

const TABLES: readonly Table[] = ['challenges', 'challengeVersions', 'runs', 'workouts', 'sets'];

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

function withVersions(versions: Library['versions']) {
  const read = new Map(versions.map((row) => [row.id, row]));
  return versionRows()
    .sync()
    .map((row) => read.get(row.id) ?? row);
}

function withWorkout(workouts: Library['workouts'], id: string) {
  const row = workoutRow(id).sync();
  if (!row) return workouts.filter((workout) => workout.id !== id);
  return workouts.some((workout) => workout.id === id)
    ? workouts.map((workout) => (workout.id === id ? row : workout))
    : [...workouts, row];
}

function withSets(sets: Library['sets'], workoutId: string) {
  const next = new Map(sets);
  const rows = readSets(setRowsOf(workoutId).all()).get(workoutId);
  if (rows) next.set(workoutId, rows);
  else next.delete(workoutId);
  return next;
}

export const librarySnapshot = live(read);
