import { StyleSheet } from 'react-native';

export const squares = StyleSheet.create({
  row: { flexDirection: 'row', gap: 3 },
  week: { flexGrow: 1, flexShrink: 1, flexBasis: '0%', gap: 3 },
  cell: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 4 },
});
