import Storage from 'expo-sqlite/kv-store';

const KEY = 'coachVoice';

function kept(): Record<string, string> {
  const raw = Storage.getItemSync(KEY);
  const parsed: unknown = raw === null ? null : JSON.parse(raw);
  if (parsed === null || typeof parsed !== 'object') return {};
  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

export const coachVoiceChoice = (language: string) => kept()[language] ?? null;

export function keepCoachVoiceChoice(language: string, voice: string | null) {
  const others = Object.entries(kept()).filter(([known]) => known !== language);
  const next = voice === null ? others : [...others, [language, voice]];
  Storage.setItemSync(KEY, JSON.stringify(Object.fromEntries(next)));
}
