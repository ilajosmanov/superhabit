import { StyleSheet, Text, View } from 'react-native';
import { t } from 'i18next';

import { useColors } from '@/components/colors';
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
      accessibilityLabel={[
        scheduleLabel(challenge),
        ...challenge.schedule.map((day, i) =>
          t('challenges:misc.scheduleDay', { n: i + 1, kind: t(`challenges:misc.dayKind.${day}`) }),
        ),
      ].join('. ')}
    >
      {heading}
      <View className="flex-row flex-wrap gap-1.5">
        {challenge.schedule.map((day, i) => (
          <View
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
      <Text className="font-sans text-sm text-muted">{t('challenges:misc.scheduleNote')}</Text>
    </View>
  );
}
