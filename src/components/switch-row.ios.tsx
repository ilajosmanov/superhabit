import { Host, Toggle } from '@expo/ui/swift-ui';
import { disabled as off, labelsHidden, tint } from '@expo/ui/swift-ui/modifiers';
import { Pressable, Text, View } from 'react-native';

import { useColors } from './colors';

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
  const colors = useColors();
  return (
    <Pressable
      accessible={false}
      disabled={disabled}
      onPress={() => onChange(!value)}
      className="flex-row items-center gap-4"
    >
      <View className="flex-1 gap-1">
        <Text className="font-sans text-base text-chalk">{label}</Text>
        <Text className="font-sans text-sm text-muted">{note}</Text>
      </View>
      <View onStartShouldSetResponder={() => true}>
        <Host ignoreSafeArea="all" matchContents>
          <Toggle
            label={label}
            isOn={value}
            onIsOnChange={onChange}
            modifiers={[labelsHidden(), tint(colors.accent), off(disabled)]}
          />
        </Host>
      </View>
    </Pressable>
  );
}
