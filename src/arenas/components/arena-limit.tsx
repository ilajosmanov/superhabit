import { useRouter } from 'expo-router';

import { ConfirmDialog } from '@/components/confirm-dialog';

export function ArenaLimit({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      title="One arena of your own at a time"
      text="On the free plan you start a new arena once yours has ended. Joining other people's arenas is always free. Pro starts as many as you like."
      action="See Pro"
      warn={false}
      cancel="Not now"
      onConfirm={() => {
        onClose();
        router.push({ pathname: '/pro', params: { from: 'arenas' } });
      }}
      onCancel={onClose}
    />
  );
}
