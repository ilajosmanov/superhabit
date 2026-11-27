import type { Transaction } from './database';
import * as schema from './schema';

export function clearDatabase(tx: Transaction) {
  const { sets, workouts, runs, challengeVersions, challenges, ...standalone } = schema;
  for (const table of [
    sets,
    workouts,
    runs,
    challengeVersions,
    challenges,
    ...Object.values(standalone),
  ])
    tx.delete(table).run();
}
