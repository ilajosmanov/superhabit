import { Host, Slider } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import { useRef } from 'react';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';

/**
 * The M3 slider on `step` stops from `min` to `max`, under the builder's numeral, with a detent haptic each
 * time it changes the amount: Material's slider plays none. The iOS file holds iOS's, which plays its own.
 * `onChange` runs on each move and again on release with the last value: tapping an already-clamped end
 * may finish without a move.
 */
export function AmountSlider({
  name,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  /** What TalkBack calls the slider. */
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
        modifiers={[semantics({ contentDescription: name })]}
        value={value}
        enabled={!disabled}
        min={min}
        max={max}
        // Compose counts the stops between the ends.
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
