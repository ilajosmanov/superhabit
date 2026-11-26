import { Text, View } from 'react-native';

import { FAILURE_TEXT, type CallFailure } from '@/account/call';
import { refusalText } from '@/arenas/arena-view';
import type { Refusal } from '@/arenas/contract';
import { Screen } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { Waiting } from '@/components/waiting';

export const failureText = (failure: CallFailure) =>
  failure === 'offline'
    ? 'Arenas need an internet connection. Connect and try again.'
    : FAILURE_TEXT[failure];

export function Unloaded({
  problem,
  refused = null,
  gone,
  waiting,
  label,
  onRetry,
}: {
  problem: CallFailure | null;
  refused?: Refusal | null;
  gone?: string;
  waiting: string;
  label?: string;
  onRetry: () => void;
}) {
  if (!problem && !refused) return <Waiting exercise="jumping-jack" text={waiting} />;
  const text = refused
    ? refused.problem === 'gone' && gone
      ? gone
      : refusalText(refused)
    : failureText(problem ?? 'failed');
  return (
    <Screen label={label}>
      <View className="items-start gap-2">
        <Text className="font-sans text-base text-soft">{text}</Text>
        <TextButton label="Try again" icon="refresh" onPress={onRetry} start />
      </View>
    </Screen>
  );
}
