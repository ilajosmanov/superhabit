import { DatePicker, HStack, Host, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  datePickerStyle,
  labelsHidden,
  opacity,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Day } from '@/lib/day';

import { useColors } from './colors';

const toDate = (day: Day) => {
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const ROWS = [0, 1, 2, 3, 4, 5];
const COLUMNS = [0, 1, 2];

const toDay = (date: Date): Day =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function DateField({
  value,
  min,
  max,
  label,
  onChange,
  children,
}: {
  value: Day;
  min: Day;
  max: Day;
  label: string;
  onChange: (day: Day) => void;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={{ overflow: 'hidden' }}>
      <Host ignoreSafeArea="all" style={StyleSheet.absoluteFill}>
        <VStack spacing={0}>
          {ROWS.map((row) => (
            <HStack key={row} spacing={0}>
              {COLUMNS.map((column) => (
                <DatePicker
                  key={column}
                  title={label}
                  selection={toDate(value)}
                  range={{ start: toDate(min), end: toDate(max) }}
                  displayedComponents={['date']}
                  onDateChange={(date) => onChange(toDay(date))}
                  modifiers={[
                    datePickerStyle('compact'),
                    labelsHidden(),
                    tint(colors.mark),
                    opacity(0.011),
                    accessibilityHidden(row + column > 0),
                  ]}
                />
              ))}
            </HStack>
          ))}
        </VStack>
      </Host>
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{ backgroundColor: colors.ground }}
      >
        {children}
      </View>
    </View>
  );
}
