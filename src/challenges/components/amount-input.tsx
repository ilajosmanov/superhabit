import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { useColors } from '@/components/colors';
import { MAX_GOAL } from '@/workout/plan/plan';

import { AmountSlider } from './amount-slider';

/** A number to set, or Max: one stop past the slider's top. */
export type Amount = number | 'max';

const label = 'font-mono text-xs tracking-widest text-muted';

/**
 * A number to set, as the builder shows it (design 05b): the giant numeral is a field (type any whole
 * number from 1, in or past the slider's range), its words on the right, and the M3 slider on `range`'s
 * stops under it. With `max`, one stop past the top is Max.
 */
export function AmountInput({
  value,
  range: { min, max, step },
  max: offersMax = false,
  limit = MAX_GOAL,
  labels,
  name,
  onChange,
}: {
  value: Amount;
  range: { min: number; max: number; step: number };
  max?: boolean;
  /** Hard limit for typed counts, independent of the slider range. */
  limit?: number;
  /** The words beside the numeral: its unit, then what it counts ("EVERY DAY"). */
  labels: readonly string[];
  /** What TalkBack calls the field and the slider. */
  name: string;
  onChange: (amount: Amount) => void;
}) {
  const colors = useColors();
  // The numeral's text while you type in it; null when the field is not focused.
  const [typing, setTyping] = useState<string | null>(null);
  // The value last shown, to tell a change from outside from a typed number the owner refused.
  const [seen, setSeen] = useState(value);
  const top = offersMax ? max + step : max;
  const at = value === 'max' ? top : Math.min(max, Math.max(min, value));
  const shown = value === 'max' ? 'Max' : String(value);
  // A change from outside (a slider drag, an edit elsewhere) also updates a still-focused field. A typed
  // number the owner refuses (a "1" on the way to "14") stays as typed; blur shows the kept value.
  if (seen !== value) {
    setSeen(value);
    if (typing !== null) setTyping(shown);
  }

  /** True when the stop changed the amount. */
  function selectStop(next: number) {
    const n = min + Math.round((next - min) / step) * step;
    const amount = n > max ? 'max' : n;
    setTyping((current) => (current === null ? null : amount === 'max' ? 'Max' : String(amount)));
    if (amount === value) return false;
    onChange(amount);
    return true;
  }

  return (
    <View className="gap-5">
      <View className="gap-1">
        {/* Clipped so the numeral sits on its baseline, like the challenge page. */}
        <View className="flex-row items-end justify-between overflow-hidden">
          <TextInput
            accessibilityLabel={name}
            value={typing ?? shown}
            // Max has no number to edit: the field opens empty, Max as its placeholder.
            onFocus={() => setTyping(value === 'max' ? '' : shown)}
            onBlur={() => setTyping(null)}
            onChangeText={(text) => {
              const digits = text.replace(/\D/g, '');
              const n = Math.min(Number(digits), limit);
              setTyping(Number(digits) > limit ? String(n) : digits);
              // Emptied or 0, the number stays until you type one.
              if (n >= 1) onChange(n);
            }}
            keyboardType="number-pad"
            maxLength={String(limit).length}
            returnKeyType="done"
            selectTextOnFocus
            cursorColor={colors.mark}
            selectionColor={colors.line}
            selectionHandleColor={colors.mark}
            placeholder={shown}
            placeholderTextColor={colors.faint}
            // One line's height (text-9xl × leading-none), pinned, so a larger system font would clip: empty,
            // Android measures by the font's taller metrics and the field would grow.
            maxFontSizeMultiplier={1}
            className="-ml-1.5 h-32 flex-1 p-0 font-sans text-9xl font-extralight leading-none tracking-tighter text-chalk ios:h-37 ios:leading-[1.15]"
          />
          <View className="items-end gap-1 pb-4">
            {labels.map((words) => (
              <Text key={words} className={label}>
                {words}
              </Text>
            ))}
          </View>
        </View>
        {/* Underlined: it's editable. Focus restyles through `style`: a changing class list remounts the view. */}
        <View
          className="border-b"
          style={{
            borderColor: typing !== null ? colors.mark : colors.edge,
            borderStyle: typing !== null ? 'solid' : 'dashed',
          }}
        />
      </View>
      {/* shortcut: its ends sit near the back-gesture zone, so a drag to the first or last stop can take two
          tries; typing the number covers it. Exclude the slider from system gestures if @expo/ui exposes it. */}
      <AmountSlider name={name} value={at} min={min} max={top} step={step} onChange={selectStop} />
    </View>
  );
}
