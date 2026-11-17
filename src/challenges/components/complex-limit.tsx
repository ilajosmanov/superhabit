import { useRouter } from 'expo-router';

import { FREE_COMPLEX_CHALLENGES } from '@/challenges/builder';
import { ConfirmDialog } from '@/components/confirm-dialog';

/** Says the free limit stops this change: archive one, or See Pro (the paywall, over the builder). */
export function ComplexLimit({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      title={`${FREE_COMPLEX_CHALLENGES} complex challenges is the free limit`}
      text="Archive one in My challenges to build another with more exercises, parts or a ladder, or keep them all with Pro. One exercise with rests stays free, growing or not, and so do ours with your numbers."
      action="See Pro"
      warn={false}
      cancel="Not now"
      onConfirm={() => {
        onClose();
        // Over the builder, so its draft is still there when Pro unlocks the change.
        router.push({ pathname: '/pro', params: { from: 'builder' } });
      }}
      onCancel={onClose}
    />
  );
}
