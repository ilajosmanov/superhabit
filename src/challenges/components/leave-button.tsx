import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { leave } from '@/challenges/library';
import { LEAVE_REASONS, type LeaveReason } from '@/challenges/leave-reason';
import { Chip, ChipRow } from '@/components/chip';
import { haptic } from '@/components/haptics';
import { IconButton } from '@/components/icon-button';
import { saveFailed } from '@/components/save-failed';
import { Sheet } from '@/components/sheet';
import { TextButton } from '@/components/text-button';
import { useColors } from '@/components/colors';

const REASONS: Record<LeaveReason, string> = {
  too_hard: 'Too hard',
  too_easy: 'Too easy',
  no_time: 'No time',
  bored: 'Got bored',
  hurt: 'Hurt or sick',
};

export function LeaveButton({ runId }: { runId: string }) {
  const colors = useColors();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<LeaveReason | null>(null);
  const cancel = () => {
    setAsking(false);
    setReason(null);
  };
  const onLeave = () => {
    setAsking(false);
    router.dismissAll();
    if (!leave(runId, reason)) saveFailed();
  };
  return (
    <>
      <IconButton
        icon="delete"
        label="Leave challenge"
        color={colors.warn}
        fill={colors.line}
        diameter={60}
        onPress={() => setAsking(true)}
      />
      <Sheet
        open={asking}
        onDismiss={cancel}
        footer={
          <View className="flex-row justify-end gap-2">
            <TextButton label="Cancel" onPress={cancel} />
            <TextButton label="Leave" color={colors.warn} onPress={onLeave} />
          </View>
        }
      >
        <View className="gap-2.5">
          <Text
            accessibilityRole="header"
            className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
          >
            Leave this challenge?
          </Text>
          <Text className="font-sans text-base leading-normal text-soft">
            Joining again starts from day 1. The days you did stay.
          </Text>
        </View>
        <View className="gap-3">
          <View className="flex-row justify-between">
            <Text className="font-label text-xs tracking-widest text-muted">WHY?</Text>
            <Text className="font-label text-xs tracking-widest text-subtle">OPTIONAL</Text>
          </View>
          <ChipRow>
            {LEAVE_REASONS.map((choice) => (
              <Chip
                key={choice}
                label={REASONS[choice]}
                selected={reason === choice}
                onPress={() => {
                  haptic('select');
                  setReason(reason === choice ? null : choice);
                }}
              />
            ))}
          </ChipRow>
        </View>
      </Sheet>
    </>
  );
}
