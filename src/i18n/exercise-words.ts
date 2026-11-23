import i18next from 'i18next';

import { flatWord } from './flat';

export const exerciseText = (english: string, lng?: string) =>
  flatWord('exercises', english, lng) ?? english;

export function exerciseCount(english: string, count: number) {
  const form = new Intl.PluralRules(i18next.language).select(count);
  const text =
    flatWord('exercises', `count:${english}_${form}`) ??
    flatWord('exercises', `count:${english}_other`);
  return text ? text.replaceAll('{{count}}', String(count)) : `${count} ${english}`;
}
