import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { canRemove, remove } from '@/challenges/builder';
import { atOf, useScreenDraft } from '@/challenges/components/build-flow';
import { PageFooter } from '@/challenges/components/page-footer';
import { RestPage } from '@/challenges/components/rest-page';
import { Screen } from '@/components/screen';

export default function RestScreen() {
  const at = atOf(useLocalSearchParams<{ part: string; step: string }>());
  const router = useRouter();
  const { t } = useTranslation('challenges');
  const { draft, change, removing } = useScreenDraft();
  return (
    <Screen
      footer={
        <PageFooter
          remove={
            canRemove(draft, at)
              ? { label: t('build.removeRest'), onPress: () => removing(remove(draft, at)) }
              : undefined
          }
          onDone={() => router.back()}
        />
      }
    >
      <View className="gap-6">
        <RestPage draft={draft} at={at} onChange={change} />
      </View>
    </Screen>
  );
}
