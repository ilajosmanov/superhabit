import { useActorRef, useSelector } from '@xstate/react';
import type { ActorRefFrom } from 'xstate';
import { t } from 'i18next';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { recovery } from '@/workout/recovery';

const KEEP_ASKING = () => {};

export function RecoverPrompt({ recovery: actor }: { recovery: ActorRefFrom<typeof recovery> }) {
  const state = useSelector(actor, (s) => s.value);
  const save = () => actor.send({ type: 'save' });
  const discard = () => actor.send({ type: 'discard' });
  if (state === 'saveFailed') {
    return (
      <ConfirmDialog
        title={t('workout:recover.saveFailedTitle')}
        text={t('workout:recover.saveFailedText')}
        action={t('workout:recover.discard')}
        cancel={t('workout:recover.tryAgain')}
        onConfirm={discard}
        onCancel={save}
        onDismiss={KEEP_ASKING}
      />
    );
  }
  if (state !== 'asking' && state !== 'discardFailed') return null;
  return (
    <ConfirmDialog
      title={t('workout:recover.title')}
      text={
        state === 'discardFailed' ? t('workout:recover.discardFailed') : t('workout:recover.text')
      }
      action={t('workout:recover.save')}
      warn={false}
      cancel={t('workout:recover.discard')}
      onConfirm={save}
      onCancel={discard}
      onDismiss={KEEP_ASKING}
    />
  );
}

export function RecoverOpenWorkout({ workoutId }: { workoutId: string }) {
  const actor = useActorRef(recovery, { input: { id: workoutId } });
  return <RecoverPrompt recovery={actor} />;
}
