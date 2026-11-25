import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { t } from 'i18next';

import { archive } from '@/challenges/library';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { saveFailed } from '@/components/save-failed';
import { IconButton } from '@/components/icon-button';

export function useArchive(challengeId: string): { ask: () => void; dialog: ReactNode } {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  return {
    ask: () => setAsking(true),
    dialog: asking && (
      <ConfirmDialog
        title={t('challenges:misc.archiveTitle')}
        text={t('challenges:misc.archiveText')}
        action={t('challenges:misc.archive')}
        onConfirm={() => {
          setAsking(false);
          if (!archive(challengeId)) return saveFailed();
          router.dismissAll();
        }}
        onCancel={() => setAsking(false)}
      />
    ),
  };
}

export function ArchiveButton({ onPress }: { onPress: () => void }) {
  return (
    <IconButton
      label={t('challenges:misc.archiveChallenge')}
      icon="archive"
      onPress={onPress}
      edge
    />
  );
}
