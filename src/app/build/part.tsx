import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { canRemovePart, removePart } from '@/challenges/builder';
import { BUILD, useScreenDraft } from '@/challenges/components/build-flow';
import { PageFooter } from '@/challenges/components/page-footer';
import { RoundsPage } from '@/challenges/components/rounds-page';
import { Screen } from '@/components/screen';
import type { Part } from '@/workout/plan/plan';

/** `?part=`: a part's rounds (design 25d), sets or a ladder, steady or building up. */
export default function PartScreen() {
  const p = Number(useLocalSearchParams<{ part: string }>().part);
  const router = useRouter();
  const { draft, change, removing, locked, fixed } = useScreenDraft();
  // The part as it was before a tap made it a ladder, so tapping Sets gives it back.
  const [before, setBefore] = useState<Part>();
  return (
    <Screen
      footer={
        <PageFooter
          remove={
            !fixed && canRemovePart(draft, p)
              ? { label: `Remove part ${p + 1}`, onPress: () => removing(removePart(draft, p)) }
              : undefined
          }
          onDone={() => router.back()}
        />
      }
    >
      <View className="gap-6">
        <RoundsPage
          draft={draft}
          part={p}
          before={before}
          onChange={change}
          onLadder={setBefore}
          kindLocked={locked}
          onRow={(at) => router.push(BUILD.row(at))}
        />
      </View>
    </Screen>
  );
}
