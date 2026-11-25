import { Host, Switch } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';

import { useColors } from './colors';

import { haptic } from './haptics';

export function Toggle({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <Host matchContents>
      <Switch
        modifiers={[semantics({ contentDescription: label })]}
        value={value}
        enabled={!disabled}
        onCheckedChange={(on) => {
          haptic(on ? 'toggle-on' : 'toggle-off');
          onChange(on);
        }}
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
  );
}
