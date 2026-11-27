import { Fragment, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { EXERCISE, still } from '@/components/figures';

import { Sheet } from '@/components/sheet';
import { IconButton } from '@/components/icon-button';
import { ExerciseFigure } from '@/components/illustrations';
import { useColors } from '@/components/colors';
import { Tile } from '@/components/figure-tile';
import { stackTiles, type CatalogEntry } from '@/challenges/catalog';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { capitalise } from '@/lib/text';

const stack = StyleSheet.create({ row: { flexDirection: 'row' }, extra: { zIndex: -1 } });
const STEP = 28;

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
        label={`All steps of ${entry.name}`}
        size={20}
        color={colors.muted}
        onPress={() => setOpen(true)}
        edge
        style={{ marginVertical: -6 }}
      />
      <Sheet open={open} onDismiss={() => setOpen(false)}>
        <StepsView entry={entry} />
      </Sheet>
    </>
  );
}

export function StepsView({ entry }: { entry: CatalogEntry }) {
  return (
    <>
      <View className="gap-2">
        <Text className="font-label text-xs tracking-widest text-muted">
          {entry.schedule ?? (entry.days === 1 ? 'ONE SESSION' : `EVERY DAY · ${entry.days} DAYS`)}
        </Text>
        <Text
          accessibilityRole="header"
          className="font-sans text-3xl font-light tracking-tight text-chalk"
        >
          {entry.name}
        </Text>
      </View>
      <StepLines entry={entry} />
    </>
  );
}

export function ExerciseStack({ exercises: all }: { exercises: readonly ExerciseId[] }) {
  const colors = useColors();
  const { exercises, shown, extra } = stackTiles(all);
  const width = 36 + STEP * (shown.length - 1);
  return (
    <View
      accessible
      accessibilityLabel={exercises.map((id) => capitalise(EXERCISES[id].name)).join(', ')}
      style={stack.row}
    >
      <Svg width={width} height={36} pointerEvents="none">
        {shown
          .map((exercise, i) => (
            <Fragment key={exercise}>
              <Rect
                x={STEP * i + 0.5}
                y={0.5}
                width={35}
                height={35}
                rx={7.5}
                fill={colors.surface}
                stroke={colors.edge}
              />
              <Path
                d={still(EXERCISE[exercise].pose)}
                transform={`translate(${STEP * i + 7} 7) scale(0.6875)`}
                fill="none"
                stroke={colors.chalk}
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Fragment>
          ))
          .reverse()}
      </Svg>
      {extra > 0 && (
        <View style={stack.extra}>
          <Tile behind>
            <Text className="font-label text-xs text-muted">+{extra}</Text>
          </Tile>
        </View>
      )}
    </View>
  );
}

export const entryViews = {
  stack: (entry: CatalogEntry) => (
    <ExerciseStack exercises={entry.steps.map((step) => step.exercise)} />
  ),
  steps: (entry: CatalogEntry) => <StepsView entry={entry} />,
};
