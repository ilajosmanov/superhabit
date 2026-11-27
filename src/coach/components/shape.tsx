import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';

import { toneColor } from './charts';
import { radar, type Spoke, type Untrained } from '@/coach/shape';
import { useColors } from '@/components/colors';
import { ExerciseFigure } from '@/components/illustrations';
import { GUTTER } from '@/components/screen';
import type { ExerciseId } from '@/exercises/registry';
import { dark, light } from '@/theme';

const BOARD = { width: 342, height: 348, radius: 118 };
const RIM_WIDTH = 72;
const FIGURE = 26;

const GLIMPSE: readonly { exercise: ExerciseId; now: number; was: number }[] = [
  { exercise: 'plank', now: 3.4, was: 2.3 },
  { exercise: 'pushup', now: 4.1, was: 2.9 },
  { exercise: 'lunge', now: 2.2, was: 2.2 },
  { exercise: 'squat', now: 3, was: 3 },
  { exercise: 'situp', now: 1.6, was: 2.2 },
  { exercise: 'wall-sit', now: 2, was: 2.9 },
];

const styles = StyleSheet.create({
  rim: { position: 'absolute', width: RIM_WIDTH, alignItems: 'center', gap: 2 },
  figure: { position: 'absolute' },
  key: { width: 14, height: 2 },
});

function Web({ drawn }: { drawn: ReturnType<typeof radar> }) {
  const colors = useColors();
  return (
    <>
      {drawn.rings.map((r) => (
        <Circle
          key={r}
          cx={drawn.center[0]}
          cy={drawn.center[1]}
          r={r}
          stroke={colors.line}
          strokeWidth={1}
          fill="none"
        />
      ))}
      {drawn.spokes.map(([x1, y1, x2, y2], i) => (
        <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={colors.line} strokeWidth={1} />
      ))}
    </>
  );
}

function useSize(board: typeof BOARD) {
  const scale = Math.min(1.15, (useWindowDimensions().width - 2 * GUTTER) / board.width);
  return {
    width: board.width * scale,
    height: board.height * scale,
    radius: board.radius * scale,
  };
}

function Legend({ then }: { then: string }) {
  const colors = useColors();
  return (
    <View importantForAccessibility="no-hide-descendants" className="flex-row items-center gap-3">
      <View className="flex-row items-center gap-1.5">
        <View style={[styles.key, { backgroundColor: colors.accent }]} />
        <Text className="font-label text-xs tracking-widest text-chalk">NOW</Text>
      </View>
      <View className="flex-row items-center gap-1.5">
        <Svg width={14} height={2}>
          <Line
            x1="0"
            y1="1"
            x2="14"
            y2="1"
            stroke={colors.muted}
            strokeWidth={1.5}
            strokeDasharray="3 3"
          />
        </Svg>
        <Text className="font-label text-xs tracking-widest text-muted">{then}</Text>
      </View>
    </View>
  );
}

export function ShapeChart({
  spokes,
  then,
  untrained,
}: {
  spokes: readonly Spoke[];
  then: string;
  untrained?: Untrained;
}) {
  const colors = useColors();
  const size = useSize(BOARD);
  const drawn = radar(spokes, size, untrained);
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="font-label text-xs tracking-widest text-muted">YOUR SHAPE</Text>
        <Legend then={then} />
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Your shape, one spoke per exercise, its length your best set on five levels, against ${then.toLowerCase()}: ${spokes.map((spoke) => spoke.spoken).join('; ')}`}
        style={{
          width: size.width,
          height: size.height,
          backgroundImage:
            colors === dark
              ? 'radial-gradient(circle at 50% 50%, rgba(242,181,68,0.09) 0%, rgba(242,181,68,0) 58%)'
              : undefined,
        }}
      >
        <Svg width={size.width} height={size.height}>
          <Web drawn={drawn} />
          <Polygon
            points={drawn.was}
            stroke={colors.muted}
            strokeWidth={1.5}
            strokeDasharray="3 4"
            strokeLinejoin="round"
            fill="none"
          />
          <Polygon
            points={drawn.now}
            fill={colors.accent}
            fillOpacity={colors === light ? 0.4 : 0.18}
            stroke={colors.mark}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {drawn.dots.map(([x, y], i) => (
            <Circle key={i} cx={x} cy={y} r={3.5} fill={colors.mark} />
          ))}
        </Svg>
        {spokes.map((spoke, i) => {
          const [x, y] = drawn.rim[i] ?? [0, 0];
          return (
            <View
              key={spoke.exercise}
              style={[styles.rim, { left: x - RIM_WIDTH / 2, top: y - 22 }]}
            >
              <ExerciseFigure exercise={spoke.exercise} size={FIGURE} />
              <Text
                numberOfLines={spoke.now === null ? 2 : 1}
                className="text-center font-label text-xs tracking-wider"
                style={{ color: toneColor(colors, spoke.tone) }}
              >
                {spoke.value}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function GlimpseShape() {
  const colors = useColors();
  const width = useWindowDimensions().width - 2 * GUTTER;
  const radius = width * 0.3;
  const size = { width, height: 2 * radius + 98, radius };
  const drawn = radar(GLIMPSE, size);
  return (
    <View style={{ width, height: size.height }}>
      <Svg width={width} height={size.height}>
        <Web drawn={drawn} />
        <Polygon
          points={drawn.was}
          stroke={colors.edge}
          strokeWidth={1.2}
          strokeDasharray="3 4"
          strokeLinejoin="round"
          fill="none"
        />
        <Polygon
          points={drawn.now}
          fill={colors.soft}
          fillOpacity={0.1}
          stroke={colors.soft}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      </Svg>
      {GLIMPSE.map(({ exercise }, i) => {
        const [x, y] = drawn.rim[i] ?? [0, 0];
        return (
          <View
            key={exercise}
            style={[styles.figure, { left: x - FIGURE / 2, top: y - FIGURE / 2 }]}
          >
            <ExerciseFigure exercise={exercise} size={FIGURE} color={colors.muted} />
          </View>
        );
      })}
    </View>
  );
}
