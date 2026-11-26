import { Button, HStack, Host, Image, Text } from '@expo/ui/swift-ui';
import {
  buttonStyle,
  disabled as off,
  font,
  foregroundStyle,
  frame,
} from '@expo/ui/swift-ui/modifiers';
import type { AndroidSymbol } from 'expo-symbols';
import type { ViewStyle } from 'react-native';

import { useColors } from './colors';
import { sfSymbol } from './icon';

export function TextButton({
  label,
  onPress,
  icon,
  trailing,
  color: given,
  disabled = false,
  wide = false,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: AndroidSymbol;
  trailing?: AndroidSymbol;
  color?: string;
  disabled?: boolean;
  wide?: boolean;
  edge?: boolean;
  start?: boolean;
  style?: ViewStyle;
}) {
  const colors = useColors();
  const color = disabled ? colors.muted : (given ?? colors.chalk);
  return (
    <Host
      ignoreSafeArea="all"
      matchContents={wide ? { vertical: true } : true}
      style={[{ minHeight: wide ? 48 : 44 }, style]}
    >
      <Button
        label={trailing ? undefined : label}
        systemImage={trailing ? undefined : icon && sfSymbol(icon)}
        onPress={onPress}
        modifiers={[
          buttonStyle('borderless'),
          font({ family: 'Geist', size: 16 }),
          foregroundStyle(color),
          off(disabled),
          ...(wide ? [frame({ maxWidth: 10_000, minHeight: 48 })] : [frame({ minHeight: 44 })]),
        ]}
      >
        {trailing && (
          <HStack spacing={6}>
            {icon && <Image systemName={sfSymbol(icon)} size={14} color={color} />}
            <Text>{label}</Text>
            <Image systemName={sfSymbol(trailing)} size={14} color={color} />
          </HStack>
        )}
      </Button>
    </Host>
  );
}
