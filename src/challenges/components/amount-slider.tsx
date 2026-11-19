import { Host, Slider } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import { useRef } from 'react';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';

export function AmountSlider({
  name,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (next: number) => boolean;
}) {
  const colors = useColors();
  const last = useRef<number | null>(null);
  return (
    <Host matchContents={{ vertical: true }}>
      <Slider
        modifiers={[semantics({ contentDescription: name })]}
        value={value}
        enabled={!disabled}
        min={min}
        max={max}
        steps={Math.max(0, (max - min) / step - 1)}
        colors={{
          thumbColor: colors.accent,
          activeTrackColor: colors.accent,
          inactiveTrackColor: colors.line,
          activeTickColor: 'transparent',
          inactiveTickColor: 'transparent',
        }}
        onValueChange={(next) => {
          last.current = next;
          if (onChange(next)) haptic('detent');
        }}
        onValueChangeFinished={() => {
          const changed = onChange(last.current ?? value);
          last.current = null;
          if (changed) haptic('detent');
        }}
      />
    </Host>
  );
}
