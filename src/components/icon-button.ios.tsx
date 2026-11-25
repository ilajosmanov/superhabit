import { Button, Host, RNHostView } from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityLabel,
  accessibilityValue,
  buttonStyle,
  disabled as off,
  frame,
} from '@expo/ui/swift-ui/modifiers';
import type { AndroidSymbol } from 'expo-symbols';
import type { ReactElement } from 'react';
import { View, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useColors } from './colors';

import { Icon } from './icon';

export function IconButton({
  icon,
  figure,
  label,
  onPress,
  checked,
  disabled = false,
  size = 24,
  color: given,
  fill,
  diameter,
  edge = false,
  style,
}: {
  label: string;
  onPress: () => void;
  checked?: boolean;
  disabled?: boolean;
  size?: number;
  color?: string;
  fill?: string;
  diameter?: number;
  edge?: boolean;
  style?: ViewStyle;
} & (
  | { icon: AndroidSymbol; figure?: undefined }
  | {
      icon?: undefined;
      figure: ReactElement;
    }
)) {
  const colors = useColors();
  const { t } = useTranslation();
  const color = given ?? colors.chalk;
  const side = diameter ?? 44;
  return (
    <Host
      matchContents
      style={[{ minWidth: side, minHeight: side }, edge ? { marginRight: -10 } : null, style]}
    >
      <Button
        onPress={onPress}
        modifiers={[
          buttonStyle(fill ? 'plain' : 'borderless'),
          frame({ minWidth: side, minHeight: side }),
          accessibilityLabel(label),
          ...(checked === undefined
            ? []
            : [
                accessibilityValue(checked ? t('toggle.on') : t('toggle.off')),
                accessibilityAddTraits(['isToggle']),
              ]),
          off(disabled),
        ]}
      >
        <RNHostView matchContents>
          {fill ? (
            <View
              style={{
                width: side,
                height: side,
                borderRadius: side / 2,
                backgroundColor: fill,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {figure ?? (icon && <Icon name={icon} size={size} color={color} />)}
            </View>
          ) : (
            (figure ?? (icon ? <Icon name={icon} size={size} color={color} /> : <></>))
          )}
        </RNHostView>
      </Button>
    </Host>
  );
}
