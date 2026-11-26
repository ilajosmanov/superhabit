import { Button, Host } from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  buttonBorderShape,
  buttonStyle,
  disabled as off,
  font,
  foregroundStyle,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { AndroidSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { useColors } from './colors';
import { sfSymbol } from './icon';

export function Chip({
  label,
  count,
  selected,
  enabled = true,
  onPress,
}: {
  label: string;
  count?: number;
  selected: boolean;
  enabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Host ignoreSafeArea="all" matchContents>
      <Button
        label={count === undefined ? label : `${label}  ${count}`}
        onPress={onPress}
        modifiers={[
          buttonStyle(selected ? 'borderedProminent' : 'bordered'),
          buttonBorderShape('capsule'),
          tint(colors.line),
          foregroundStyle(selected ? colors.chalk : colors.soft),
          font({ family: 'Geist', size: 15, weight: 'medium' }),
          off(!enabled),
          ...(selected ? [accessibilityAddTraits(['isSelected'])] : []),
        ]}
      />
    </Host>
  );
}

export function ActionChip({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: AndroidSymbol;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Host ignoreSafeArea="all" matchContents>
      <Button
        label={label}
        systemImage={sfSymbol(icon)}
        onPress={onPress}
        modifiers={[
          buttonStyle('borderedProminent'),
          buttonBorderShape('capsule'),
          tint(colors.line),
          foregroundStyle(colors.chalk),
          font({ family: 'Geist', size: 15, weight: 'medium' }),
        ]}
      />
    </Host>
  );
}

export function ChipDivider() {
  const colors = useColors();
  return <View style={{ width: 1, height: 20, backgroundColor: colors.line }} />;
}

export function ChipRow({
  scroll = false,
  inset = 0,
  children,
}: {
  scroll?: boolean;
  inset?: number;
  children: ReactNode;
}) {
  if (!scroll) return <View className="flex-row flex-wrap gap-2">{children}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, alignItems: 'center', paddingHorizontal: inset }}
    >
      {children}
    </ScrollView>
  );
}
