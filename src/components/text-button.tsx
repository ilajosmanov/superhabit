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
