import i18next from 'i18next';

export function flatWord(namespace: 'exercises' | 'suggested', key: string): string | null {
  for (const language of [i18next.language, 'en']) {
    const found: unknown = i18next.getResource(language, namespace, key, { keySeparator: false });
    if (typeof found === 'string') return found;
  }
  return null;
}
