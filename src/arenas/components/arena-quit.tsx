import { useState } from 'react';

import { quitWords } from '@/arenas/arena-view';
import type { Detail } from '@/arenas/contract';
import { useColors } from '@/components/colors';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { IconButton } from '@/components/icon-button';

export function ArenaQuit({
  detail,
  busy,
  onQuit,
}: {
  detail: Detail;
  busy: boolean;
  onQuit: () => void;
}) {
  const colors = useColors();
  const [asking, setAsking] = useState(false);
  const words = quitWords(detail);
  return (
    <>
      <IconButton
        icon="delete"
        label={words.label}
        color={colors.warn}
        fill={colors.line}
        diameter={60}
        disabled={busy}
        onPress={() => setAsking(true)}
      />
      {asking && (
        <ConfirmDialog
          title={words.title}
          text={words.text}
          action={words.action}
          cancel="Stay"
          disabled={busy}
          onConfirm={() => {
            setAsking(false);
            onQuit();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
