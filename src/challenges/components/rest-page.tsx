import { Text, View } from 'react-native';

import { setRest, type At, type Draft } from '@/challenges/builder';
import { Segments } from '@/components/segments';

const mono = 'font-label text-xs tracking-widest text-muted';
/** A rest's seconds to pick, here and on the + page. */
export const RESTS = [10, 20, 30, 60, 90] as const;

/** A rest on a part's spine (design 25e): its seconds. Its screen is `app/build/rest.tsx`. */
export function RestPage({
  draft,
  at,
  onChange,
}: {
  draft: Draft;
  at: At;
  onChange: (next: (d: Draft) => Draft) => void;
}) {
  const row = draft.parts[at.part]?.steps[at.step];
  if (!row || row.exercise !== 'rest') return null;
  const secs = row.goal.type === 'seconds' ? row.goal.n : null;
  return (
    <>
      <View className="gap-1">
        <Text className="font-sans text-[22px] tracking-tight text-chalk">Rest</Text>
        <Text className={mono}>
          PART {at.part + 1} · EVERY {draft.parts[at.part]?.ladder ? 'RUNG' : 'ROUND'}
        </Text>
      </View>
      <View className="gap-2">
        <Text className={mono}>SECONDS</Text>
        <Segments
          choices={RESTS}
          value={secs}
          onChange={(s) => onChange((d) => setRest(d, at, s))}
        />
      </View>
    </>
  );
}
