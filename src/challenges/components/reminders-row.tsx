import { useActorRef, useSelector } from '@xstate/react';

import { changeReminders, remindersStatus } from '@/challenges/notifications';
import { SettingsRow } from '@/components/settings';

export function RemindersRow() {
  const status = useActorRef(remindersStatus);
  const on = useSelector(status, ({ context }) => context.on);
  const asks = useSelector(status, ({ context }) => context.asks);
  return (
    <SettingsRow
      icon="notifications"
      label="Reminders"
      value={on === null ? undefined : on ? 'On' : 'Off'}
      trail={asks ? 'open' : 'away'}
      onPress={changeReminders}
    />
  );
}
