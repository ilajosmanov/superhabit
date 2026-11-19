import { Canvas, Path, Skia, useClock, type SkPath } from '@shopify/react-native-skia';
import { Suspense, use, useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';
import { displayCorners, type Corners } from 'reprepgo-display-corners';

import { dark as colors } from '@/theme';

function Drain({
  path,
  totalS,
  leftS,
  width,
  height,
  stroke,
}: {
  path: SkPath;
  totalS: number;
  leftS: number;
  width: number;
  height: number;
  stroke: number;
}) {
  const [startS] = useState(leftS);
  const clock = useClock();
  const end = useDerivedValue(() => Math.max(0, startS - clock.get() / 1000) / totalS);
  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      <Path path={path} style="stroke" strokeWidth={stroke} color={colors.chalk} opacity={0.16} />
      <Path
        path={path}
        style="stroke"
        strokeWidth={stroke}
        strokeCap="round"
        color={colors.accent}
        end={end}
      />
    </Canvas>
  );
}

type Clock = { totalS: number; leftS: number };

const EDGE_INSET = 5;

export function EdgeClock(props: Clock) {
  // shortcut: a turn during one countdown keeps its old corners; listen for orientation if a phone with
  // uneven top and bottom corners shows it.
  const [read] = useState(displayCorners);
  return (
    <Suspense fallback={null}>
      <Edge read={read} {...props} />
    </Suspense>
  );
}

function Edge({ read, ...props }: Clock & { read: Promise<Corners | null> }) {
  const { width, height } = useWindowDimensions();
  const corners = use(read);
  const at = (display: number | undefined) => {
    const r = display === undefined ? 30 : Math.max(0, display - EDGE_INSET);
    return { x: r, y: r };
  };
  const path = Skia.PathBuilder.Make()
    .addRRect({
      rect: Skia.XYWHRect(EDGE_INSET, EDGE_INSET, width - 2 * EDGE_INSET, height - 2 * EDGE_INSET),
      topLeft: at(corners?.topLeft),
      topRight: at(corners?.topRight),
      bottomRight: at(corners?.bottomRight),
      bottomLeft: at(corners?.bottomLeft),
    })
    .detach();
  return (
    <View className="absolute inset-0" pointerEvents="none">
      <Drain path={path} width={width} height={height} stroke={8} {...props} />
    </View>
  );
}

export function RingClock({
  size,
  children,
  ...props
}: Clock & { size: number; children: ReactNode }) {
  const path = Skia.PathBuilder.Make()
    .addArc(Skia.XYWHRect(6, 6, size - 12, size - 12), -90, 359.9)
    .detach();
  return (
    <View style={{ width: size, height: size }} className="items-center justify-center">
      <View className="absolute inset-1.5 rounded-full bg-ground/55" />
      <View className="absolute inset-0">
        <Drain path={path} width={size} height={size} stroke={12} {...props} />
      </View>
      {children}
    </View>
  );
}

export function BarClock({ width, ...props }: Clock & { width: number }) {
  const path = Skia.PathBuilder.Make()
    .moveTo(6, 6)
    .lineTo(width - 6, 6)
    .detach();
  return <Drain path={path} width={width} height={12} stroke={12} {...props} />;
}
