import { useRouter } from 'expo-router';
import { useState } from 'react';
import { t } from 'i18next';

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
        label={t('challenges:misc.leaveChallenge')}
        color={colors.warn}
        fill={colors.line}
        diameter={60}
        onPress={() => setAsking(true)}
      />
      {asking && (
        <ConfirmDialog
          title={t('challenges:misc.leaveTitle')}
          text={t('challenges:misc.leaveText')}
          action={t('challenges:misc.leave')}
          onConfirm={onLeave}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
