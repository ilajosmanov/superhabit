import {
  Host,
  RNHostView,
  Spacer,
  Text,
  TextButton as ComposeTextButton,
} from '@expo/ui/jetpack-compose';
import { fillMaxWidth, width } from '@expo/ui/jetpack-compose/modifiers';
import type { AndroidSymbol } from 'expo-symbols';
import type { ViewStyle } from 'react-native';

import { BUTTON_ICON_GAP } from '@/theme';
import { useColors } from './colors';

import { Icon } from './icon';

/** Material's text button ("Leave challenge", "Done"): a 48dp target and the platform ripple, in Geist. */
export function TextButton({
  label,
  onPress,
  icon,
  trailing,
  color: given,
  disabled = false,
  wide = false,
  edge = false,
  start = false,
  style,
}: {
  label: string;
  onPress: () => void;
  /** A leading Material Symbol. */
  icon?: AndroidSymbol;
  /** A Material Symbol after the label: where it leads ("Find a challenge →"). */
  trailing?: AndroidSymbol;
  color?: string;
  disabled?: boolean;
  /** As wide as its parent, like the primary above it, so the press ripple matches. */
  wide?: boolean;
  /** At the end of a row: its 12dp of padding overhang, so what it shows lines up with the row's end. */
  edge?: boolean;
  /** At the start of a column of text: its padding overhangs left, so the label lines up with the text. */
  start?: boolean;
  /** Places the Compose host. */
  style?: ViewStyle;
}) {
  const colors = useColors();
  const color = given ?? colors.chalk;
  return (
    <Host
      matchContents={wide ? { vertical: true } : true}
      style={{ marginRight: edge ? -12 : undefined, marginLeft: start ? -12 : undefined, ...style }}
    >
      <ComposeTextButton
        onClick={onPress}
        enabled={!disabled}
        modifiers={wide ? [fillMaxWidth()] : undefined}
      >
        {icon && (
          <RNHostView matchContents>
            <Icon name={icon} size={16} color={disabled ? colors.muted : color} />
          </RNHostView>
        )}
        {icon && <Spacer modifiers={[width(BUTTON_ICON_GAP)]} />}
        <Text color={disabled ? colors.muted : color} style={{ fontFamily: 'Geist', fontSize: 16 }}>
          {label}
        </Text>
        {trailing && <Spacer modifiers={[width(BUTTON_ICON_GAP)]} />}
        {trailing && (
          <RNHostView matchContents>
            <Icon name={trailing} size={16} color={disabled ? colors.muted : color} />
          </RNHostView>
        )}
      </ComposeTextButton>
    </Host>
  );
}
