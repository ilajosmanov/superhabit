import { useRouter } from 'expo-router';
import { t } from 'i18next';

import { FREE_COMPLEX_CHALLENGES } from '@/challenges/builder';
import { ConfirmDialog } from '@/components/confirm-dialog';

export function ComplexLimit({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      title={t('challenges:shapes.limitTitle', { count: FREE_COMPLEX_CHALLENGES })}
      text={t('challenges:shapes.limitDialog')}
      action={t('challenges:shapes.seePro')}
      warn={false}
      cancel={t('actions.notNow')}
      onConfirm={() => {
        onClose();
        router.push({ pathname: '/pro', params: { from: 'builder' } });
      }}
      onCancel={onClose}
    />
  );
}
