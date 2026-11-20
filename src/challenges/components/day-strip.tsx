import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { dayWord, type RunView } from '@/challenges/run-view';
import { addDays, dayLabel } from '@/lib/day';
import { haptic } from '@/components/haptics';
import { useColors } from '@/components/colors';
import { PlainView } from '@/components/plain';

const strip = StyleSheet.create({
  day: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  bar: { overflow: 'hidden', borderRadius: 4 },
  fill: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  dot: { width: 4, height: 4, borderRadius: 2 },
});

export function DayStrip({
  run,
  selected,
  onSelect,
}: {
  run: RunView;
  selected: number;
  onSelect: (day: number) => void;
}) {
  const colors = useColors();
  const width = useRef(1);
  const last = useRef(selected);
  const select = (day: number) => {
    const clamped = Math.min(run.days - 1, Math.max(0, day));
    if (clamped === last.current) return;
    last.current = clamped;
    haptic('select');
    onSelect(clamped);
  };
  const pick = (x: number) => select(Math.floor((x / width.current) * run.days));
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-8, 8],
    failOffsetY: [-12, 12],
    onBegin: (e) => {
      last.current = selected;
      pick(e.x);
    },
    onUpdate: (e) => pick(e.x),
  });

  const today = run.day - 1;
  const label = `${selected === today ? 'TODAY' : `DAY ${selected + 1}`} · ${dayLabel(addDays(run.from, selected))}`;
  const word = dayWord(run, selected);
  const tried = (run.progress[selected] ?? 0) > 0;
  return (
    <View className="gap-1">
      <View className="flex-row justify-between">
        <Text className="font-label text-xs tracking-widest text-chalk">{label}</Text>
        <Text
          className="font-label text-xs tracking-widest"
          style={{ color: tried ? colors.mark : colors.muted }}
        >
          {word}
        </Text>
      </View>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Days of this challenge"
          accessibilityValue={{ text: `${label}, ${word}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            last.current = selected;
            select(selected + (nativeEvent.actionName === 'increment' ? 1 : -1));
          }}
          onLayout={({ nativeEvent }) => {
            width.current = nativeEvent.layout.width;
          }}
          className="-mx-1 h-13 flex-row"
        >
          {Array.from({ length: run.days }, (_, i) => {
            const on = i === selected;
            return (
              <PlainView key={i} style={strip.day}>
                <PlainView
                  style={[
                    strip.bar,
                    {
                      width: on ? 6 : 4,
                      height: run.restDays?.includes(i) ? 4 : i < run.day ? 28 : 10,
                      backgroundColor: on ? colors.faint : colors.line,
                    },
                  ]}
                >
                  <PlainView
                    style={[
                      strip.fill,
                      {
                        height: `${(run.progress[i] ?? 0) * 100}%`,
                        backgroundColor: colors.accent,
                      },
                    ]}
                  />
                </PlainView>
                <PlainView
                  style={[
                    strip.dot,
                    { backgroundColor: i === today ? colors.chalk : 'transparent' },
                  ]}
                />
              </PlainView>
            );
          })}
        </View>
      </GestureDetector>
    </View>
  );
}
