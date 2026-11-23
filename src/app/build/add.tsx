import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { addExercise, addPart, swap, type Shape } from '@/challenges/builder';
import { AddPage, type Adding } from '@/challenges/components/add-page';
import { atOf, BUILD, useScreenDraft } from '@/challenges/components/build-flow';
import { CircuitButton } from '@/challenges/components/shape-picker';
import { Screen } from '@/components/screen';
import { TonalButton } from '@/components/tonal-button';
import { type ExerciseId } from '@/exercises/registry';
import { exerciseName } from '@/workout/exercise-words';

export default function AddScreen() {
  const params = useLocalSearchParams<{ kind: string; part?: string; step?: string }>();
  const router = useRouter();
  const { t } = useTranslation('challenges');
  const { draft, change, leaving } = useScreenDraft();
  const at = atOf(params);
  const [adding, setAdding] = useState<Adding>(
    params.kind === 'part'
      ? { kind: 'part' }
      : params.kind === 'swap'
        ? { kind: 'swap', at }
        : { kind: 'seam', seam: { part: at.part, index: at.step } },
  );

  const addingPart = (shape: Shape, exercises: readonly [ExerciseId, ...ExerciseId[]]) => {
    const next = addPart(draft, shape, exercises);
    if (next === draft) return router.back();
    leaving(next, () => router.replace(BUILD.part(draft.parts.length)));
  };
  const swapped = adding.kind === 'swap' ? draft.parts[at.part]?.steps[at.step] : undefined;

  return (
    <Screen
      footer={
        adding.kind === 'part' && adding.shape === 'circuit' ? (
          <CircuitButton
            picked={adding.picked ?? []}
            onBuild={(exercises) => addingPart('circuit', exercises)}
          />
        ) : swapped && swapped.exercise !== 'rest' ? (
          <TonalButton
            label={t('build.keep', { exercise: exerciseName(swapped.exercise) })}
            wide
            onPress={() => router.back()}
          />
        ) : undefined
      }
    >
      <View className="gap-6">
        <AddPage
          draft={draft}
          adding={adding}
          onChange={change}
          onExercise={(exercise) => {
            if (adding.kind === 'swap')
              return leaving(swap(draft, adding.at, exercise), () => router.back());
            if (adding.kind !== 'seam') return;
            const next = addExercise(draft, adding.seam, exercise);
            if (next === draft) return router.back();
            leaving(next, () =>
              router.replace(BUILD.row({ part: adding.seam.part, step: adding.seam.index })),
            );
          }}
          onAdding={setAdding}
          onPart={addingPart}
          onClose={() => router.back()}
        />
      </View>
    </Screen>
  );
}
