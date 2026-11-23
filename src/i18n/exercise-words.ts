import i18next from 'i18next';

const word = (key: string): string | null => {
  for (const language of [i18next.language, 'en']) {
    const found: unknown = i18next.getResource(language, 'exercises', key, { keySeparator: false });
    if (typeof found === 'string') return found;
  }
  return null;
};

export const exerciseText = (english: string) => word(english) ?? english;

export function exerciseCount(english: string, count: number) {
  const form = new Intl.PluralRules(i18next.language).select(count);
  const text = word(`count:${english}_${form}`) ?? word(`count:${english}_other`);
  return text ? text.replaceAll('{{count}}', String(count)) : `${count} ${english}`;
}
