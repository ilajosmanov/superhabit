import { DatePickerDialog, Host } from '@expo/ui/jetpack-compose';
import { useState } from 'react';
import { View } from 'react-native';

import { shortDate } from '@/arenas/arena-view';
import { lastStart } from '@/arenas/contract';
import { Chip, ChipRow } from '@/components/chip';
import { useColors } from '@/components/colors';
import { addDays, type Day } from '@/lib/day';

const localNoon = (day: Day) => new Date(`${day}T12:00:00`);

export function StartDay({
  today,
  start,
  onPick,
}: {
  today: Day;
  start: Day;
  onPick: (day: Day) => void;
}) {
  const colors = useColors();
  const [picking, setPicking] = useState(false);
  const tomorrow = addDays(today, 1);
  const later = start > tomorrow;
  return (
    <View>
      <ChipRow>
        <Chip label="Today" selected={start === today} onPress={() => onPick(today)} />
        <Chip label="Tomorrow" selected={start === tomorrow} onPress={() => onPick(tomorrow)} />
        <Chip
          label={later ? shortDate(start) : 'Later…'}
          selected={later}
          onPress={() => setPicking(true)}
        />
      </ChipRow>
      {picking && (
        <Host matchContents style={{ position: 'absolute' }}>
          <DatePickerDialog
            initialDate={start}
            showVariantToggle={false}
            selectableDates={{ start: localNoon(today), end: localNoon(lastStart(today)) }}
            color={colors.accent}
            elementColors={{
              containerColor: colors.surface,
              titleContentColor: colors.muted,
              headlineContentColor: colors.chalk,
              weekdayContentColor: colors.muted,
              subheadContentColor: colors.muted,
              navigationContentColor: colors.chalk,
              dayContentColor: colors.chalk,
              disabledDayContentColor: colors.faint,
              selectedDayContainerColor: colors.accent,
              selectedDayContentColor: colors.ink,
              todayContentColor: colors.chalk,
              todayDateBorderColor: colors.chalk,
              dividerColor: colors.line,
            }}
            onDateSelected={(date) => {
              setPicking(false);
              onPick(date.toISOString().slice(0, 10));
            }}
            onDismissRequest={() => setPicking(false)}
          />
        </Host>
      )}
    </View>
  );
}
