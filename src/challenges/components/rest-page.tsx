import { Text, View } from 'react-native';
import { t } from 'i18next';

import { setRest, type At, type Draft } from '@/challenges/builder';
import { Segments } from '@/components/segments';

const mono = 'font-label text-xs tracking-widest text-muted';
export const RESTS = [10, 20, 30, 60, 90] as const;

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
        <Text className="font-sans text-[22px] tracking-tight text-chalk">
          {t('challenges:part.rest')}
        </Text>
        <Text className={mono}>
          {t(
            draft.parts[at.part]?.ladder ? 'challenges:add.everyRung' : 'challenges:add.everyRound',
            {
              number: at.part + 1,
            },
          )}
        </Text>
      </View>
      <View className="gap-2">
        <Text className={mono}>{t('challenges:part.seconds')}</Text>
        <Segments
          choices={RESTS}
          value={secs}
          onChange={(s) => onChange((d) => setRest(d, at, s))}
        />
      </View>
    </>
  );
}
