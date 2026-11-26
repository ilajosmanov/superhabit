import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useColors } from './colors';
import type { ExerciseKey } from './figures';
import { ExerciseFigure } from './illustrations';

const styles = StyleSheet.create({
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

export function Tile({
  behind = false,
  layer,
  children,
}: {
  behind?: boolean;
  layer?: number;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.tile,
        { borderColor: colors.edge, backgroundColor: colors.surface },
        behind && styles.behind,
        layer !== undefined && { zIndex: layer },
      ]}
    >
      {children}
    </View>
  );
}

export const FigureTile = ({
  exercise,
  behind,
  layer,
}: {
  exercise: ExerciseKey;
  behind?: boolean;
  layer?: number;
}) => (
  <Tile behind={behind} layer={layer}>
    <ExerciseFigure exercise={exercise} size={22} />
  </Tile>
);
