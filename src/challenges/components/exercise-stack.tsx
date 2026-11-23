import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t } from 'i18next';

import { Sheet } from '@/components/sheet';
import { IconButton } from '@/components/icon-button';
import { ExerciseFigure } from '@/components/illustrations';
import { useColors } from '@/components/colors';
import type { CatalogEntry } from '@/challenges/catalog';
import { type ExerciseId } from '@/exercises/registry';
import { exerciseName } from '@/workout/exercise-words';
import { capitalise } from '@/lib/text';

const MAX_TILES = 5;

const stack = StyleSheet.create({
  row: { flexDirection: 'row' },
  tile: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
  },
  behind: { marginLeft: -8 },
});

function StepLines({ entry }: { entry: CatalogEntry }) {
  return (
    <View className="gap-3.5">
      <View className="gap-2.5">
        {entry.steps.map((step, i) => (
          <View key={`${i}-${step.name}`} className="flex-row items-center gap-2.5">
            <ExerciseFigure exercise={step.exercise} size={20} />
            <Text className="font-sans text-base text-soft">{step.name}</Text>
            <Text className="font-label text-xs text-muted">{step.goal}</Text>
          </View>
        ))}
      </View>
      {entry.note && (
        <Text className="font-label text-xs tracking-widest text-muted">{entry.note}</Text>
      )}
    </View>
  );
}

export function StepsButton({ entry }: { entry: CatalogEntry }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        icon="info"
        label={t('challenges:misc.allSteps', { name: entry.name })}
        size={20}
        color={colors.muted}
        onPress={() => setOpen(true)}
        edge
        style={{ marginVertical: -6 }}
      />
      <Sheet open={open} onDismiss={() => setOpen(false)}>
        <View className="gap-2">
          <Text className="font-label text-xs tracking-widest text-muted">
            {entry.schedule ??
              (entry.days === 1
                ? t('challenges:misc.oneSession')
                : t('challenges:misc.everyDayFor', { count: entry.days }))}
          </Text>
          <Text
            accessibilityRole="header"
            className="font-sans text-3xl font-light tracking-tight text-chalk"
          >
            {entry.name}
          </Text>
        </View>
        <StepLines entry={entry} />
      </Sheet>
    </>
  );
}

export function ExerciseStack({ exercises: all }: { exercises: readonly ExerciseId[] }) {
  const exercises = [...new Map(all.map((id) => [exerciseName(id), id])).values()];
  const shown = exercises.length > MAX_TILES + 1 ? exercises.slice(0, MAX_TILES) : exercises;
  const extra = exercises.length - shown.length;
  const colors = useColors();
  const tile = [stack.tile, { borderColor: colors.edge, backgroundColor: colors.surface }];

  return (
    <View
      accessible
      accessibilityLabel={exercises.map((id) => capitalise(exerciseName(id))).join(', ')}
      style={stack.row}
    >
      {shown.map((exercise, i) => (
        <View key={exercise} style={[tile, i > 0 && stack.behind, { zIndex: shown.length - i }]}>
          <ExerciseFigure exercise={exercise} size={22} />
        </View>
      ))}
      {extra > 0 && (
        <View style={[tile, stack.behind]}>
          <Text className="font-label text-xs text-muted">+{extra}</Text>
        </View>
      )}
    </View>
  );
}
