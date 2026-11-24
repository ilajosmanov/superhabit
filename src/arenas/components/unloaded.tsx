import { Text, View } from 'react-native';

import { FAILURE_TEXT, type CallFailure } from '@/account/call';
import { Screen } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { Waiting } from '@/components/waiting';

export function Unloaded({
  problem,
  waiting,
  label,
  onRetry,
}: {
  problem: CallFailure | null;
  waiting: string;
  label?: string;
  onRetry: () => void;
}) {
  if (!problem) return <Waiting exercise="jumping-jack" text={waiting} />;
  return (
    <Screen label={label}>
      <View className="items-start gap-2">
        <Text className="font-sans text-base text-soft">{FAILURE_TEXT[problem]}</Text>
        <TextButton label="Try again" icon="refresh" onPress={onRetry} start />
      </View>
    </Screen>
  );
}
