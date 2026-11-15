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

/** iOS's borderless text button ("Leave challenge", "Done"), in Geist; the Android file holds Material's. */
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
  /** A leading symbol, by its Material name. */
  icon?: AndroidSymbol;
  /** A symbol after the label, by its Material name: where it leads ("Find a challenge →"). */
  trailing?: AndroidSymbol;
  color?: string;
  disabled?: boolean;
  /** As wide as its parent, like the primary above it. */
  wide?: boolean;
  /** At the end of a row: no overhang on iOS, whose borderless button has no padding to hide. */
  edge?: boolean;
  /** At the start of a column of text: no overhang on iOS either. */
  start?: boolean;
  /** Places the SwiftUI host. */
  style?: ViewStyle;
}) {
  const colors = useColors();
  const color = disabled ? colors.muted : (given ?? colors.chalk);
  return (
    // The host's height is known from the first frame (the button's own minimum), not only once SwiftUI
    // reports its size a frame or two later: a card that mounts with these at the bottom (the paused set)
    // otherwise grows upward in steps and the buttons slide while it does.
    <Host
      matchContents={wide ? { vertical: true } : true}
      style={[{ minHeight: wide ? 48 : 44 }, style]}
    >
      <Button
        // A label's symbol always leads, so a trailing one is laid out by hand.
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
