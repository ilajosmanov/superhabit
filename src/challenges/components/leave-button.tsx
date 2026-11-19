import { useRouter } from 'expo-router';
import { useState } from 'react';

import { leave } from '@/challenges/library';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { IconButton } from '@/components/icon-button';
import { saveFailed } from '@/components/save-failed';
import { useColors } from '@/components/colors';

export function LeaveButton({ runId }: { runId: string }) {
  const colors = useColors();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const onLeave = () => {
    router.dismissAll();
    if (!leave(runId)) saveFailed();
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
      {asking && (
        <ConfirmDialog
          title="Leave this challenge?"
          text="Joining again starts from day 1. The days you did stay."
          action="Leave"
          onConfirm={onLeave}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
