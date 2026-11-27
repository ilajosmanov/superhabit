import { equal } from '@/lib/equal';

import type { Challenge, ScheduledDay } from './prescription';

export const isRestDay = (plan: Pick<Challenge, 'schedule'>, day: number) =>
  plan.schedule?.[day - 1] === 'rest';

export const firstTrainingDay = (plan: Pick<Challenge, 'schedule'>) =>
  (plan.schedule?.indexOf('training') ?? 0) + 1;

export const trainingDays = (plan: Pick<Challenge, 'days' | 'schedule'>) =>
  plan.schedule?.filter((day) => day === 'training').length ?? plan.days;

const restOf = (schedule: Challenge['schedule']) => (schedule?.includes('rest') ? schedule : null);

export function withRests(challenge: Challenge, schedule: Challenge['schedule']): Challenge {
  if (equal(restOf(challenge.schedule), restOf(schedule))) return challenge;
  const { name, days, dailyTotal, restartOnMiss, parts } = challenge;
  return { name, days, dailyTotal, restartOnMiss, parts, ...(schedule && { schedule }) };
}

export function weeklySchedule(
  days: number,
  training: readonly number[] = [1, 3, 5],
): ScheduledDay[] {
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    training.length === 0 ||
    training.some((n) => !Number.isInteger(n) || n < 1 || n > 7)
  ) {
    throw new Error('weekly schedule needs a positive duration and training days from 1 to 7');
  }
  const schedule: ScheduledDay[] = Array.from({ length: days }, (_, i) =>
    training.includes((i % 7) + 1) ? 'training' : 'rest',
  );
  if (!schedule.includes('training')) throw new Error('schedule needs a training day');
  return schedule;
}

export function scheduleLabel({ days, schedule }: Pick<Challenge, 'days' | 'schedule'>) {
  if (!schedule) return days === 1 ? 'ONE SESSION' : 'TRAIN EVERY DAY';
  const training = schedule.filter((day) => day === 'training').length;
  const rest = days - training;
  return `${training} ${training === 1 ? 'WORKOUT' : 'WORKOUTS'} · ${rest} REST ${rest === 1 ? 'DAY' : 'DAYS'}`;
}
