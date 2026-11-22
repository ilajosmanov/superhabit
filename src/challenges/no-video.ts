import { daysBetween, today as dayOf, type Day } from '@/lib/day';
import { VIDEO_DAYS } from '@/workout/video-days';

export const noVideoWords = (startedAt: number, today: Day, inCloud: boolean) =>
  !inCloud && daysBetween(dayOf(new Date(startedAt)), today) > VIDEO_DAYS
    ? `VIDEO GONE AFTER ${VIDEO_DAYS} DAYS`
    : 'NO VIDEO';
