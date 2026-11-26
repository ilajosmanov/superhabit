import { DatePicker, Host } from '@expo/ui/swift-ui';
import { tint } from '@expo/ui/swift-ui/modifiers';
import { View } from 'react-native';

import { lastStart } from '@/arenas/contract';
import { Chip, ChipRow } from '@/components/chip';
import { useColors } from '@/components/colors';
import { addDays, today as dayOf, type Day } from '@/lib/day';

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
  const tomorrow = addDays(today, 1);
  return (
    <View className="gap-3">
      <ChipRow>
        <Chip label="Today" selected={start === today} onPress={() => onPick(today)} />
        <Chip label="Tomorrow" selected={start === tomorrow} onPress={() => onPick(tomorrow)} />
      </ChipRow>
      <Host matchContents>
        <DatePicker
          title="Another day"
          selection={localNoon(start)}
          range={{ start: localNoon(today), end: localNoon(lastStart(today)) }}
          displayedComponents={['date']}
          onDateChange={(date) => onPick(dayOf(date))}
          modifiers={[tint(colors.accent)]}
        />
      </Host>
    </View>
  );
}
