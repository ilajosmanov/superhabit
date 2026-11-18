import { defineRelations } from 'drizzle-orm';

import * as schema from './schema';

/** How the tables join, so a feature can read with `db.query.<table>.findMany({ with })`. */
export const relations = defineRelations(schema, (r) => ({
  challenges: {
    current: r.one.challengeVersions({
      from: r.challenges.currentVersionId,
      to: r.challengeVersions.id,
    }),
  },
  workouts: {
    sets: r.many.sets(),
  },
  sets: {
    workout: r.one.workouts({ from: r.sets.workoutId, to: r.workouts.id }),
  },
}));
