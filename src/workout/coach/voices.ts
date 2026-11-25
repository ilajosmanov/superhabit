import type { Language } from '@/i18n/resources';

import { VOICE_TAGS } from './voice';

export type Tier = 'premium' | 'enhanced' | 'standard';

export type CoachVoice = {
  id: string;
  name: string | null;
  number: number;
  tag: string;
  tier: Tier;
};

type PhoneVoice = { identifier: string; name: string; quality: string; language: string };

const HIDDEN = [
  /^com\.apple\.speech\.synthesis\.voice\./,
  /^com\.apple\.eloquence\./,
  /-network$/i,
  /-language$/i,
];

const RANK: Record<Tier, number> = { premium: 0, enhanced: 1, standard: 2 };

const tagOf = (language: string) => {
  const [base, region] = language.replace('_', '-').split('-');
  return region ? `${base.toLowerCase()}-${region.toUpperCase()}` : base.toLowerCase();
};

function tierOf({ identifier, quality }: PhoneVoice): Tier {
  if (identifier.includes('.premium.')) return 'premium';
  if (identifier.includes('.enhanced.') || quality === 'Enhanced') return 'enhanced';
  return 'standard';
}

export function coachVoices(language: Language, voices: readonly PhoneVoice[]): CoachVoice[] {
  const wanted = VOICE_TAGS[language];
  const seen = new Set<string>();
  const sorted = voices
    .filter((voice) => tagOf(voice.language).split('-')[0] === language)
    .filter((voice) => !HIDDEN.some((hidden) => hidden.test(voice.identifier)))
    .filter((voice) => !seen.has(voice.identifier) && seen.add(voice.identifier))
    .map((voice) => ({
      id: voice.identifier,
      name: voice.name && voice.name !== voice.identifier ? voice.name : null,
      tag: tagOf(voice.language),
      tier: tierOf(voice),
    }))
    .sort(
      (a, b) =>
        Number(b.tag === wanted) - Number(a.tag === wanted) ||
        a.tag.localeCompare(b.tag) ||
        RANK[a.tier] - RANK[b.tier] ||
        (a.name ?? '').localeCompare(b.name ?? '') ||
        a.id.localeCompare(b.id),
    );
  let unnamed = 0;
  return sorted.map((voice) => ({ ...voice, number: voice.name === null ? ++unnamed : 0 }));
}

export const keptVoice = (voices: readonly CoachVoice[], kept: string | null) =>
  voices.find((voice) => voice.id === kept) ?? null;
