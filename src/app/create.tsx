import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { toEntry } from '@/challenges/catalog';
import { ChallengeCard } from '@/challenges/components/catalog';
import { useComplexTaken } from '@/challenges/components/build-flow';
import { ShapePicker } from '@/challenges/components/shape-picker';
import { SUGGESTED_CHALLENGES } from '@/challenges/suggested';
import { Screen } from '@/components/screen';

export default function CreateScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const taken = useComplexTaken();
  const { t } = useTranslation('challenges');
  if (from === 'ours') {
    return (
      <Screen title={t('create.fromOurs')} intro={t('create.fromOursIntro')}>
        <View className="gap-2.5">
          {SUGGESTED_CHALLENGES.map(({ id, challenge }) => (
            <ChallengeCard
              key={id}
              entry={toEntry(id, challenge)}
              href={{ pathname: '/build', params: { copy: id } }}
            />
          ))}
        </View>
      </Screen>
    );
  }
  return (
    <Screen title={t('create.title')} intro={t('create.intro')}>
      <ShapePicker
        ours={SUGGESTED_CHALLENGES.map(({ challenge }) => challenge.name)}
        taken={taken}
      />
    </Screen>
  );
}
