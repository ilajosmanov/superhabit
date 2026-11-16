import { Host, Slider } from '@expo/ui/swift-ui';
import { accessibilityLabel, disabled, tint } from '@expo/ui/swift-ui/modifiers';

import { useRef } from 'react';

import { useColors } from '@/components/colors';

/**
 * iOS's slider on `step` stops from `min` to `max`, under the builder's numeral. `onChange` runs on each
 * move and again on release with the last value.
 */
export function AmountSlider({
  name,
  value,
  min,
  max,
  step,
  disabled: off,
  onChange,
}: {
  /** What VoiceOver calls the slider. */
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Shown but greyed and still: kept in place so the sheet doesn't jump when it comes and goes. */
  disabled?: boolean;
  /** True when the move changed the amount. */
  onChange: (next: number) => boolean;
}) {
  const colors = useColors();
  const last = useRef<number | null>(null);
  return (
    <Host matchContents={{ vertical: true }}>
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
