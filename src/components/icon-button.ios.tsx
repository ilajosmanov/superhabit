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

import { useColors } from './colors';

import { Icon } from './icon';

/**
 * iOS's icon button around a symbol (or a `figure` of our own): a 44pt target. `fill` gives it a disc (glass
 * over the camera), `diameter` sizes that disc; `checked` makes it a switch, read out as on or off.
 */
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
  /** At the end of a row: its padding overhangs, so what it shows lines up with the row's end. */
  edge?: boolean;
  style?: ViewStyle;
} & (
  | { icon: AndroidSymbol; figure?: undefined }
  | {
      icon?: undefined;
      /** Drawn instead of a symbol. */
      figure: ReactElement;
    }
)) {
  const colors = useColors();
  const color = given ?? colors.chalk;
  const side = diameter ?? 44;
  return (
    // Its size is known from the first frame (the button's own minimum), not only once SwiftUI reports it a
    // frame or two later: a row sharing space with it (Done beside the feedback disc) otherwise shifts.
    <Host
      matchContents
      style={[{ minWidth: side, minHeight: side }, edge ? { marginRight: -10 } : null, style]}
    >
      <Button
        onPress={onPress}
        modifiers={[
          // A filled one draws its disc below, at the full `diameter`: SwiftUI's prominent circle sizes
          // itself to the label plus its own padding, so it came out smaller than the diameter and sat
          // low in its frame beside a 60pt button.
          buttonStyle(fill ? 'plain' : 'borderless'),
          frame({ minWidth: side, minHeight: side }),
          accessibilityLabel(label),
          ...(checked === undefined
            ? []
            : [accessibilityValue(checked ? 'On' : 'Off'), accessibilityAddTraits(['isToggle'])]),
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
