import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { toEntry } from '@/challenges/catalog';
import { ChallengeCard } from '@/challenges/components/catalog';
import { useComplexTaken } from '@/challenges/components/build-flow';
import { ShapePicker } from '@/challenges/components/shape-picker';
import { SUGGESTED_CHALLENGES } from '@/challenges/suggested';
import { Screen } from '@/components/screen';

export default function CreateScreen() {
  const { from, arena } = useLocalSearchParams<{ from?: string; arena?: string }>();
  const taken = useComplexTaken();
  if (from === 'ours') {
    return (
      <Screen title="From ours" intro="Copy one of ours, then make it yours.">
        <View className="gap-2.5">
          {SUGGESTED_CHALLENGES.map(({ id, challenge }) => (
            <ChallengeCard
              key={id}
              entry={toEntry(id, challenge)}
              href={{
                pathname: '/build',
                params: { copy: id, ...(arena !== undefined && { arena }) },
              }}
            />
          ))}
        </View>
      </Screen>
    );
  }
  return (
    <Screen
      title="New challenge"
      intro="Pick a shape to start from. Every number and exercise stays yours to change."
    >
      <ShapePicker
        ours={SUGGESTED_CHALLENGES.map(({ challenge }) => challenge.name)}
        taken={taken}
        arena={arena}
      />
    </Screen>
  );
}
