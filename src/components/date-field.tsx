import { DatePickerDialog, Host } from '@expo/ui/jetpack-compose';
import { useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';

import type { Day } from '@/lib/day';

import { useColors } from './colors';

const toDate = (day: Day) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date): Day => date.toISOString().slice(0, 10);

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
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        android_ripple={{ color: colors.surface }}
      >
        {children}
      </Pressable>
      {open && (
        <Host matchContents style={{ position: 'absolute' }}>
          <DatePickerDialog
            initialDate={value}
            selectableDates={{ start: toDate(min), end: toDate(max) }}
            color={colors.mark}
            onDateSelected={(date) => {
              setOpen(false);
              onChange(toDay(date));
            }}
            onDismissRequest={() => setOpen(false)}
          />
        </Host>
      )}
    </>
  );
}
