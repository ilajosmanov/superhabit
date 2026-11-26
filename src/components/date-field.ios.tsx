import { DatePicker, Host, Popover, Rectangle } from '@expo/ui/swift-ui';
import { datePickerStyle, frame, opacity, tint } from '@expo/ui/swift-ui/modifiers';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Day } from '@/lib/day';

import { useColors } from './colors';

const toDate = (day: Day) => {
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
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
  const [open, setOpen] = useState(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)}>
      {children}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Host ignoreSafeArea="all" style={StyleSheet.absoluteFill}>
          <Popover isPresented={open} onIsPresentedChange={setOpen}>
            <Popover.Trigger>
              <Rectangle modifiers={[opacity(0)]} />
            </Popover.Trigger>
            <Popover.Content>
              <DatePicker
                title={label}
                selection={toDate(value)}
                range={{ start: toDate(min), end: toDate(max) }}
                displayedComponents={['date']}
                onDateChange={(date) => {
                  setOpen(false);
                  onChange(toDay(date));
                }}
                modifiers={[datePickerStyle('graphical'), tint(colors.mark), frame({ width: 320 })]}
              />
            </Popover.Content>
          </Popover>
        </Host>
      </View>
    </Pressable>
  );
}
