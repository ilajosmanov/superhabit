import { afterEach, expect, test } from 'vite-plus/test';

import { dateLocale, dayLabel, nameDays } from '@/lib/day';

import { translateDays } from './dates';

afterEach(() => nameDays(null));

test('day labels read their names and order from the language files', () => {
  translateDays('en-GB');
  expect(dayLabel('2026-11-10')).toBe('TUE 10 NOV');
  expect(dateLocale()).toBe('en-GB');
});

test('another language can rename and reorder the parts', () => {
  nameDays({
    weekdays: ['НД', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'],
    months: ['СІЧ', 'ЛЮТ', 'БЕР', 'КВІ', 'ТРА', 'ЧЕР', 'ЛИП', 'СЕР', 'ВЕР', 'ЖОВ', 'ЛИС', 'ГРУ'],
    label: ({ weekday, date, month }) => `${weekday}, ${date} ${month}`,
    locale: 'uk',
  });
  expect(dayLabel('2026-11-10')).toBe('ВТ, 10 ЛИС');
});
