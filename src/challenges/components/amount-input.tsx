import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { t } from 'i18next';

import { useColors } from '@/components/colors';
import { MAX_GOAL } from '@/workout/plan/plan';

import { AmountSlider } from './amount-slider';

export type Amount = number | 'max';

const label = 'font-label text-xs tracking-widest text-muted';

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
  limit?: number;
  labels: readonly string[];
  name: string;
  onChange: (amount: Amount) => void;
}) {
  const colors = useColors();
  const [typing, setTyping] = useState<string | null>(null);
  const [seen, setSeen] = useState(value);
  const top = offersMax ? max + step : max;
  const at = value === 'max' ? top : Math.min(max, Math.max(min, value));
  const shown = value === 'max' ? t('challenges:misc.max') : String(value);
  if (seen !== value) {
    setSeen(value);
    if (typing !== null) setTyping(shown);
  }

  function selectStop(next: number) {
    const n = min + Math.round((next - min) / step) * step;
    const amount = n > max ? 'max' : n;
    setTyping((current) =>
      current === null ? null : amount === 'max' ? t('challenges:misc.max') : String(amount),
    );
    if (amount === value) return false;
    onChange(amount);
    return true;
  }

  return (
    <View className="gap-5">
      <View className="gap-1">
        <View className="flex-row items-end justify-between overflow-hidden">
          <TextInput
            accessibilityLabel={name}
            value={typing ?? shown}
            onFocus={() => setTyping(value === 'max' ? '' : shown)}
            onBlur={() => setTyping(null)}
            onChangeText={(text) => {
              const digits = text.replace(/\D/g, '');
              const n = Math.min(Number(digits), limit);
              setTyping(Number(digits) > limit ? String(n) : digits);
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
            maxFontSizeMultiplier={1}
            className="-ml-1.5 h-32 flex-1 p-0 font-sans text-9xl font-extralight leading-numeral tracking-tighter text-chalk ios:h-37"
          />
          <View className="items-end gap-1 pb-4">
            {labels.map((words) => (
              <Text key={words} className={label}>
                {words}
              </Text>
            ))}
          </View>
        </View>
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
