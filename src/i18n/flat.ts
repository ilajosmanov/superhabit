import i18next from 'i18next';

export function flatWord(
  namespace: 'exercises' | 'suggested',
  key: string,
  lng: string = i18next.language,
): string | null {
  for (const language of [lng, 'en']) {
    const found: unknown = i18next.getResource(language, namespace, key, { keySeparator: false });
    if (typeof found === 'string') return found;
  }
  return null;
}
