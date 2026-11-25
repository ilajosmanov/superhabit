import { Text, View } from 'react-native';

import { Toggle } from './toggle';

export function SwitchRow({
  label,
  note,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  note: string;
  value: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View className="flex-row items-center gap-4">
      <View className="flex-1 gap-1">
        <Text className="font-sans text-base text-chalk">{label}</Text>
        <Text className="font-sans text-sm text-muted">{note}</Text>
      </View>
      <Toggle label={label} value={value} onChange={onChange} disabled={disabled} />
    </View>
  );
}
