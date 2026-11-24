import type { ExerciseId } from '@/exercises/registry';
import { readChallengePlan, sessionOn, type Block, type Challenge } from '@/workout/plan/plan';

export type Amounts = { set: number; day: number };

type Planned = Pick<Challenge, 'days' | 'parts' | 'schedule'>;
type Day = readonly Block[];

export const sessionsOf = ({ days, parts, schedule }: Planned) =>
  Array.from({ length: days }, (_, i) => i + 1)
    .filter((day) => schedule?.[day - 1] !== 'rest')
    .map((day) => sessionOn({ days, parts, schedule }, day));

export function together(challenges: Planned[]): Day[] {
  const each = challenges.map(sessionsOf);
  return Array.from({ length: Math.max(0, ...each.map(({ length }) => length)) }, (_, day) =>
    each.flatMap((sessions) => sessions[day] ?? []),
  );
}

export function amountsOf(days: Day[]) {
  const most = new Map<ExerciseId, Amounts>();
  for (const session of days) {
    const day = new Map<ExerciseId, Amounts>();
    for (const { rounds, steps } of session)
      for (const { exercise, goal } of steps) {
        if (exercise === 'rest' || goal.type === 'max') continue;
        const so = day.get(exercise) ?? { set: 0, day: 0 };
        day.set(exercise, { set: Math.max(so.set, goal.n), day: so.day + rounds * goal.n });
      }
    for (const [exercise, { set, day: total }] of day) {
      const so = most.get(exercise) ?? { set: 0, day: 0 };
      most.set(exercise, { set: Math.max(so.set, set), day: Math.max(so.day, total) });
    }
  }
  return most;
}

const SECONDS_A_REP = 3;

export const longestSeconds = (days: Day[]) =>
  Math.max(
    0,
    ...days.map((session) =>
      session.reduce(
        (total, { rounds, steps }) =>
          total +
          rounds *
            steps.reduce(
              (one, { exercise, goal }) =>
                goal.type === 'max'
                  ? one
                  : one +
                    (exercise !== 'rest' && goal.type === 'reps' ? SECONDS_A_REP : 1) * goal.n,
              0,
            ),
        0,
      ),
    ),
  );

export function sessionsUpTo(
  plan: unknown,
  { days, dailyTotal }: Pick<Challenge, 'days' | 'dailyTotal'>,
  trainingDays: number,
) {
  const read = readChallengePlan(plan, days, dailyTotal);
  return read ? sessionsOf({ ...read, days }).slice(0, Math.max(1, trainingDays)) : [];
}
