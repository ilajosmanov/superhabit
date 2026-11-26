export const LEAVE_REASONS = ['too_hard', 'too_easy', 'no_time', 'bored', 'hurt'] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];
