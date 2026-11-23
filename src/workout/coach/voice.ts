import type { Language } from '@/i18n/resources';

export const VOICE_TAGS: Record<Language, string> = {
  en: 'en-US',
  es: 'es-ES',
  pt: 'pt-PT',
  de: 'de-DE',
  fr: 'fr-FR',
  uk: 'uk-UA',
};

const tagOf = (language: string) => language.replace('_', '-').toLowerCase();

export function voiceFor(
  language: Language,
  voices: readonly { language: string }[],
): string | null {
  const wanted = VOICE_TAGS[language];
  if (voices.length === 0) return wanted;
  const tags = voices.map((voice) => tagOf(voice.language));
  if (tags.includes(wanted.toLowerCase())) return wanted;
  return (
    voices.find((_, at) => tags[at].split('-')[0] === language)?.language.replace('_', '-') ?? null
  );
}
