import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { canRemove, remove } from '@/challenges/builder';
import { atOf, BUILD, useScreenDraft } from '@/challenges/components/build-flow';
import { PageFooter } from '@/challenges/components/page-footer';
import { RowPage } from '@/challenges/components/row-page';
import { Screen } from '@/components/screen';
import { exerciseName } from '@/workout/exercise-words';

export default function RowScreen() {
  const at = atOf(useLocalSearchParams<{ part: string; step: string }>());
  const router = useRouter();
  const { t } = useTranslation('challenges');
  const { draft, change, removing, fixed, locked } = useScreenDraft();
  const row = draft.parts[at.part]?.steps[at.step];
  return (
    <Screen
      footer={
        <PageFooter
          remove={
            !fixed && row && row.exercise !== 'rest' && canRemove(draft, at)
              ? {
                  label: t('build.remove', { exercise: exerciseName(row.exercise) }),
                  onPress: () => removing(remove(draft, at)),
                }
              : undefined
          }
          onDone={() => router.back()}
        />
      }
    >
      <View className="gap-6">
        <RowPage
          draft={draft}
          at={at}
          onChange={change}
          onSwap={fixed ? null : () => router.push(BUILD.swap(at))}
          kindLocked={locked}
        />
      </View>
    </Screen>
  );
}
