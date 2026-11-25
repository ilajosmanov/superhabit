import i18next from 'i18next';
import { autoName, type Draft } from './builder';
import { LANGUAGES } from '@/i18n/resources';
import { suggestedName } from '@/i18n/suggested-words';

const same = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

const suggestedKeys = () =>
  Object.keys(i18next.getResourceBundle('en', 'suggested') ?? {}).filter(
    (key) => !key.startsWith('about:'),
  );

export function shownName(name: string, plan: Pick<Draft, 'parts'> | null): string {
  const english = suggestedKeys().find((key) =>
    LANGUAGES.some((lng) => same(name, suggestedName(key, lng))),
  );
  if (english) return suggestedName(english);
  if (plan && LANGUAGES.some((lng) => same(name, autoName(plan, lng)))) return autoName(plan);
  return name;
}
