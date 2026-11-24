import type { Month } from '@/coach/month';
import { EXERCISES } from '@/exercises/registry';
import { dateParts } from '@/lib/day';

type Numbers = Month['exercises'][number];

const MOST_TEST_BARS = 8;

export const spokenUnit = ({ unit }: Numbers) => (unit === 'seconds' ? 'seconds' : 'reps');

export const shortDate = (day: string) => {
  const { date, month } = dateParts(day);
  return `${date} ${month}`;
};

export function testBars(numbers: Numbers) {
  const tests = numbers.tests.slice(-MOST_TEST_BARS);
  const spoken = tests
    .map(({ day, amount }) => `${amount} ${spokenUnit(numbers)} on ${shortDate(day)}`)
    .join(', ');
  return { tests, label: `${EXERCISES[numbers.exercise].name} tests, oldest first: ${spoken}` };
}
