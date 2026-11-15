import { Host, Slider } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';

/**
 * The M3 slider on `step` stops from `min` to `max`, under the builder's numeral, with a detent haptic each
 * time it changes the amount: Material's slider plays none. The iOS file holds iOS's, which plays its own.
 */
export function AmountSlider({
  name,
  value,
  min,
  max,
  step,
  onValueChange,
  onValueChangeFinished,
}: {
  /** What TalkBack calls the slider. */
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** True when the move changed the amount. */
  onValueChange: (next: number) => boolean;
  onValueChangeFinished: () => boolean;
}) {
  const colors = useColors();
  return (
    <Host matchContents={{ vertical: true }}>
      <Slider
        modifiers={[semantics({ contentDescription: name })]}
        value={value}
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
          if (onValueChange(next)) haptic('detent');
        }}
        onValueChangeFinished={() => {
          if (onValueChangeFinished()) haptic('detent');
        }}
      />
    </Host>
  );
}
