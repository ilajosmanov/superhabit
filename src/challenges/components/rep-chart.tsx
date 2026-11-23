import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { t } from 'i18next';

import { exerciseText } from '@/workout/exercise-words';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { depthText, past, type Gauge } from '@/lib/depth';
import type { Attempt } from '@/workout/plan/results';

const HEIGHT = 112;
const COLUMN = 48;
const GAP = 6;
const MAX_BAR = 24;

export function RepChart({
  attempts,
  gauge,
  selected,
  onSelect,
}: {
  attempts: readonly Attempt[];
  gauge: Gauge;
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const column = Math.max(COLUMN, attempts.length ? width / attempts.length : 0);
  const bar = Math.min(MAX_BAR, column - GAP);
  const content = Math.max(width, column * attempts.length);
  const reach = Math.max(
    1.25,
    ...attempts.map(({ depth }) => (depth === null ? 0 : past(depth, gauge))),
  );
  const tall = (depth: number) => (Math.max(0, past(depth, gauge)) / reach) * HEIGHT;
  const line = HEIGHT - tall(gauge.down);
  return (
    <View
      className="border-b border-line"
      style={{ height: HEIGHT }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row" style={{ width: content, height: HEIGHT }}>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: line,
                width: content,
                height: 1,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: 4,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: colors.chalk,
                  opacity: 0.6,
                }}
              />
            </View>
            {attempts.map(({ depth, counted, cue }, i) => (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={t('challenges:misc.repLabel', {
                  n: i + 1,
                  depth:
                    depth === null
                      ? ''
                      : t('challenges:misc.repDepth', { depth: depthText(depth) }),
                  result: counted
                    ? t('challenges:misc.counted')
                    : cue
                      ? t('challenges:misc.notCountedCue', { cue: exerciseText(cue) })
                      : t('challenges:misc.notCounted'),
                })}
                accessibilityState={{ selected: selected === i }}
                onPress={() => {
                  if (selected !== i) haptic('select');
                  onSelect(i);
                }}
                className="items-center justify-end"
                style={{ width: column, height: HEIGHT }}
              >
                <View
                  className="rounded-t-sm"
                  style={{
                    width: bar,
                    height: Math.max(2, depth === null ? 0 : tall(depth)),
                    backgroundColor: counted ? colors.accent : colors.warn,
                    opacity: selected === null || selected === i ? 1 : 0.35,
                  }}
                />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
