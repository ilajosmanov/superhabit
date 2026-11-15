import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';

import { archive } from '@/challenges/library';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { saveFailed } from '@/components/save-failed';
import { IconButton } from '@/components/icon-button';

/**
 * Archiving, asked first (it is permanent): `ask` opens the dialog, which the page renders. iOS's header
 * button is a native bar item (so it takes the system's colours, like the back arrow beside it) and calls
 * `ask` itself; Android's is `ArchiveButton`.
 */
export function useArchive(challengeId: string): { ask: () => void; dialog: ReactNode } {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  return {
    ask: () => setAsking(true),
    dialog: asking && (
      <ConfirmDialog
        title="Archive this challenge?"
        text="This can’t be undone. To do it again, you’ll need to create a new challenge."
        action="Archive"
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

/** Android's header button for `useArchive`, at the row's end. */
export function ArchiveButton({ onPress }: { onPress: () => void }) {
  return <IconButton label="Archive challenge" icon="archive" onPress={onPress} edge />;
}
