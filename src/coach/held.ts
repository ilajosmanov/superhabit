import type { Month } from './month';

export const atLimit = ({ limitSet }: Pick<Month['exercises'][number], 'limitSet'>) =>
  limitSet !== null;

export const held = (best: number, before: number | null, limit: boolean) =>
  limit || before === null ? best : Math.max(best, before);
