import { FilledTonalButton, Host, RNHostView, Spacer, Text } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, height, width } from '@expo/ui/jetpack-compose/modifiers';
import type { AndroidSymbol } from 'expo-symbols';

import { BUTTON_ICON_GAP, COMPOSE_LABEL } from '@/theme';
import { useColors } from './colors';

import { Icon } from './icon';

/**
 * Material's filled tonal button: a footer's second action with the amber key, as tall (60dp). `wide`
 * fills the row, for a footer where it is the only action.
 */
export function TonalButton({
  label,
  icon,
  onPress,
  wide = false,
  disabled = false,
}: {
  label: string;
  /** A leading Material Symbol. */
  icon?: AndroidSymbol;
  onPress: () => void;
  wide?: boolean;
  disabled?: boolean;
}) {
  const colors = useColors();
  // Compose dims a disabled button's own colours, not these set by hand: the label says it instead.
  const content = disabled ? colors.muted : colors.chalk;
  return (
    <Host matchContents={wide ? { vertical: true } : true}>
      <FilledTonalButton
        onClick={onPress}
        enabled={!disabled}
        colors={{ containerColor: colors.line, contentColor: colors.chalk }}
        contentPadding={{ start: icon ? 20 : 24, end: 24 }}
        modifiers={wide ? [height(60), fillMaxWidth()] : [height(60)]}
      >
        {icon && (
          <RNHostView matchContents>
            <Icon name={icon} size={20} color={content} />
          </RNHostView>
        )}
        {icon && <Spacer modifiers={[width(BUTTON_ICON_GAP)]} />}
        <Text color={content} style={{ ...COMPOSE_LABEL, fontSize: 17 }}>
          {label}
        </Text>
      </FilledTonalButton>
    </Host>
  );
}
