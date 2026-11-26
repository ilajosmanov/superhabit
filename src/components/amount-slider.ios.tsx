import { Host, Slider } from '@expo/ui/swift-ui';
import { accessibilityLabel, disabled, tint } from '@expo/ui/swift-ui/modifiers';

import { useRef } from 'react';

import { useColors } from '@/components/colors';

export function AmountSlider({
  name,
  value,
  min,
  max,
  step,
  disabled: off,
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
    <Host ignoreSafeArea="all" matchContents={{ vertical: true }}>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        onValueChange={(next) => {
          last.current = next;
          onChange(next);
        }}
        onEditingChanged={(editing) => {
          if (editing) return;
          onChange(last.current ?? value);
          last.current = null;
        }}
        modifiers={[accessibilityLabel(name), tint(colors.accent), disabled(off === true)]}
      />
    </Host>
  );
}
