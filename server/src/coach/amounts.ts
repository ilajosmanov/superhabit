import { readChallengePlan, sessionOn, type Challenge, type Session } from '@/workout/plan/plan';

export type Amounts = { set: number; day: number };

export const sessionsOf = ({
  days,
  parts,
  schedule,
}: Pick<Challenge, 'days' | 'parts' | 'schedule'>) =>
  Array.from({ length: days }, (_, i) => i + 1)
    .filter((day) => schedule?.[day - 1] !== 'rest')
    .map((day) => sessionOn({ days, parts, schedule }, day));

export function amountsOf(sessions: Session[]) {
  const most = new Map<string, Amounts>();
  for (const session of sessions) {
    const day = new Map<string, Amounts>();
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

export const longestSeconds = (sessions: Session[]) =>
  Math.max(
    ...sessions.map((session) =>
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

export const askedUpTo = (...upTo: Parameters<typeof sessionsUpTo>) =>
  Object.fromEntries(amountsOf(sessionsUpTo(...upTo)));
