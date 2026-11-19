import { Button, Host } from '@expo/ui/swift-ui';
import {
  buttonStyle,
  controlSize,
  disabled as off,
  font,
  foregroundStyle,
  frame,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { AndroidSymbol } from 'expo-symbols';

import { useColors } from './colors';
import { sfSymbol } from './icon';

export function TonalButton({
  label,
  icon,
  onPress,
  wide = false,
  disabled = false,
}: {
  label: string;
  icon?: AndroidSymbol;
  onPress: () => void;
  wide?: boolean;
  disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <Host matchContents={wide ? { vertical: true } : true}>
      <Button
        label={label}
        systemImage={icon && sfSymbol(icon)}
        onPress={onPress}
        modifiers={[
          buttonStyle('bordered'),
          controlSize('extraLarge'),
          tint(colors.line),
          foregroundStyle(disabled ? colors.muted : colors.chalk),
          font({ family: 'Geist', size: 17, weight: 'medium' }),
          ...(wide ? [frame({ maxWidth: 10_000 })] : []),
          off(disabled),
        ]}
      />
    </Host>
  );
}
