import { Text, View } from 'react-native';

import { DAY_CHOICES, RUN_MAX, setDays, type Draft } from '@/challenges/builder';
import { AmountInput } from '@/components/amount-input';
import { Segments } from '@/components/segments';

export function BuilderDays({
  draft,
  note,
  onChange,
}: {
  draft: Draft;
  note?: string;
  onChange: (next: (d: Draft) => Draft) => void;
}) {
  return (
    <View className="gap-5">
      <Text className="font-label text-xs tracking-widest text-muted">DAYS</Text>
      <AmountInput
        value={draft.days}
        range={{ min: 1, max: RUN_MAX, step: 1 }}
        limit={RUN_MAX}
        labels={['DAYS']}
        name="Days"
        onChange={(days) => {
          if (days !== 'max') onChange((d) => setDays(d, days));
        }}
      />
      <Segments
        choices={DAY_CHOICES}
        value={draft.days}
        onChange={(days) => onChange((d) => setDays(d, days))}
      />
      {note && <Text className="font-sans text-sm text-muted">{note}</Text>}
    </View>
  );
}
