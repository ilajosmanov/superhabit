import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';

import { toneColor } from './charts';
import { radar, type Spoke, type Untrained } from '@/coach/shape';
import { useColors } from '@/components/colors';
import { ExerciseFigure } from '@/components/illustrations';
import { GUTTER } from '@/components/screen';
import { dark, light } from '@/theme';

const BOARD = { width: 342, height: 348, radius: 118 };
const EMPTY = { width: 342, height: 320, radius: 112 };
const EMPTY_SPOKES = 6;
const RIM_WIDTH = 72;

const styles = StyleSheet.create({
  rim: { position: 'absolute', width: RIM_WIDTH, alignItems: 'center', gap: 2 },
  key: { width: 14, height: 2 },
});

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
              <ExerciseFigure exercise={spoke.exercise} size={26} />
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

export function EmptyWeb() {
  const colors = useColors();
  const size = useSize(EMPTY);
  const drawn = radar(
    Array.from({ length: EMPTY_SPOKES }, () => ({ now: 0, was: 0 })),
    size,
  );
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Your shape, empty until you have trained more days"
      style={{ width: size.width, height: size.height }}
    >
      <Svg width={size.width} height={size.height}>
        {drawn.rings.map((r) => (
          <Circle
            key={r}
            cx={drawn.center[0]}
            cy={drawn.center[1]}
            r={r}
            stroke={colors.line}
            strokeWidth={1}
            strokeDasharray="2 5"
            fill="none"
          />
        ))}
        {drawn.spokes.map(([x1, y1, x2, y2], i) => (
          <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={colors.line} strokeWidth={1} />
        ))}
      </Svg>
    </View>
  );
}
