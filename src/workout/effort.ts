export const EFFORTS = ['easy', 'okay', 'hard'] as const;
export type Effort = (typeof EFFORTS)[number];
