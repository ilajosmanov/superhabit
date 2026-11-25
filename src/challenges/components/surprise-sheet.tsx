import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { exerciseWords } from '@/workout/exercise-words';
import { Sheet } from '@/components/sheet';
import { isHold } from '@/challenges/hold';
import { ONE_GO } from '@/challenges/one-go';
import { ExerciseFigure } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { type ExerciseId } from '@/exercises/registry';
import { capitalise } from '@/lib/text';

function SurpriseSheet({
  open,
  exercise: id,
  onDismiss,
  onStart,
}: {
  open: boolean;
  exercise: ExerciseId;
  onDismiss: () => void;
  onStart: () => void;
}) {
  const exercise = exerciseWords(id);
  return (
    <Sheet open={open} onDismiss={onDismiss}>
      <View className="gap-4">
        <Text className="font-label text-xs tracking-widest text-muted">
          {t('challenges:misc.surpriseKicker')}
        </Text>
        <View className="flex-row items-center gap-4">
          <View className="size-16 items-center justify-center rounded-2xl border border-edge bg-ground">
            <ExerciseFigure exercise={id} size={36} />
          </View>
          <Text
            accessibilityRole="header"
            className="flex-1 font-sans text-4xl font-light tracking-tight text-chalk"
          >
            {capitalise(exercise.name)}
          </Text>
        </View>
      </View>

      <Text className="font-sans text-base leading-normal text-soft">
        {isHold(id) ? t('challenges:misc.surpriseHold') : t('challenges:misc.surpriseReps')}{' '}
        {t('challenges:misc.justOnce')}
      </Text>

      <Text className="font-label text-xs tracking-widest text-muted">
        {exercise.place.toLocaleUpperCase()}
      </Text>

      <PrimaryButton
        label={t('challenges:misc.start')}
        accessibilityLabel={t('challenges:misc.startExercise', { exercise: exercise.name })}
        onPress={onStart}
      />
    </Sheet>
  );
}

export function useSurprise() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<ExerciseId>(ONE_GO[0]);
  return {
    pick: () => {
      setPicked(ONE_GO[Math.floor(Math.random() * ONE_GO.length)]);
      setOpen(true);
    },
    sheet: (
      <SurpriseSheet
        open={open}
        exercise={picked}
        onDismiss={() => setOpen(false)}
        onStart={() => {
          if (!open) return;
          setOpen(false);
          router.push({ pathname: '/workout/[id]', params: { id: picked } });
        }}
      />
    ),
  };
}
