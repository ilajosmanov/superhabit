import { t } from 'i18next';

import { nameDays } from '@/lib/day';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;
const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

export function translateDays(locale: string | undefined) {
  nameDays({
    locale,
    weekdays: WEEKDAYS.map((i) => t(`date.weekdays.${i}`)),
    months: MONTHS.map((i) => t(`date.months.${i}`)),
    label: ({ weekday, date, month }) => t('date.label', { weekday, date, month }),
  });
}
