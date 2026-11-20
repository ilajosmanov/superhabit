import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { PlainView } from '@/components/plain';
import type { Challenge } from '@/workout/plan/plan';
import { scheduleLabel } from '@/workout/plan/schedule';

const square = StyleSheet.create({ day: { width: 12, height: 12, borderRadius: 4 } });

export function SchedulePreview({ challenge }: { challenge: Challenge }) {
  const colors = useColors();
  if (!challenge.schedule) return null;
  const heading = (
    <Text className="font-label text-xs tracking-widest text-muted">
      {scheduleLabel(challenge)}
    </Text>
  );
  return (
    <View
      className="gap-3"
      accessible
      accessibilityLabel={`${scheduleLabel(challenge)}. ${challenge.schedule.map((day, i) => `Day ${i + 1}: ${day}`).join('. ')}`}
    >
      {heading}
      <View className="flex-row flex-wrap gap-1.5">
        {challenge.schedule.map((day, i) => (
          <PlainView
            key={i}
            style={[
              square.day,
              day === 'rest'
                ? { borderWidth: 1, borderColor: colors.muted }
                : { backgroundColor: colors.accent },
            ]}
          />
        ))}
      </View>
      <Text className="font-sans text-sm text-muted">
        Filled days are workouts. Outlined days are rest.
      </Text>
    </View>
  );
}
