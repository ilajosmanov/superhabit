import { Host, Switch } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import { Pressable, Text, View } from 'react-native';

import { useColors } from './colors';

import { haptic } from './haptics';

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
  const flip = (on: boolean) => {
    haptic(on ? 'toggle-on' : 'toggle-off');
    onChange(on);
  };
  return (
    <Pressable
      accessible={false}
      focusable={false}
      importantForAccessibility="no"
      disabled={disabled}
      onPress={() => flip(!value)}
      className="flex-row items-center gap-4"
    >
      <View className="flex-1 gap-1">
        <Text className="font-sans text-base text-chalk">{label}</Text>
        <Text className="font-sans text-sm text-muted">{note}</Text>
      </View>
      <View onStartShouldSetResponder={() => true}>
        <Host matchContents>
          <Switch
            modifiers={[semantics({ contentDescription: label })]}
            value={value}
            enabled={!disabled}
            onCheckedChange={flip}
            colors={{
              checkedTrackColor: colors.accent,
              checkedThumbColor: colors.ink,
              checkedBorderColor: colors.accent,
              uncheckedTrackColor: colors.ground,
              uncheckedThumbColor: colors.faint,
              uncheckedBorderColor: colors.faint,
              disabledCheckedTrackColor: colors.accent,
              disabledCheckedThumbColor: colors.ink,
              disabledCheckedBorderColor: colors.accent,
              disabledUncheckedTrackColor: colors.ground,
              disabledUncheckedThumbColor: colors.faint,
              disabledUncheckedBorderColor: colors.faint,
            }}
          />
        </Host>
      </View>
    </Pressable>
  );
}
