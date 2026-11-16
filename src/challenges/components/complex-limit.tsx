import { useRouter } from 'expo-router';

import { FREE_COMPLEX_CHALLENGES } from '@/challenges/builder';
import { ConfirmDialog } from '@/components/confirm-dialog';

/** Says the free limit stops this change, and where to archive one. */
export function ComplexLimit({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      title={`${FREE_COMPLEX_CHALLENGES} complex challenges is the free limit`}
      text="Archive one to build another with more exercises, parts or a ladder. One exercise with rests stays free, growing or not. Unlimited comes with the paid plan, soon."
      action="My challenges"
      warn={false}
      cancel="Not now"
      onConfirm={() => {
        onClose();
        router.navigate('/challenges');
      }}
      onCancel={onClose}
    />
  );
}
