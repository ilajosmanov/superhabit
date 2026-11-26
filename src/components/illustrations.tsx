import {
  Canvas,
  Group,
  Path as SkiaPath,
  Skia,
  useClock,
  type SkPath,
} from '@shopify/react-native-skia';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useDerivedValue, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import {
  CAMERA_SCENE,
  EXERCISE,
  type ExerciseKey,
  HEAD,
  ring,
  SCENE_SQUAT,
  still,
} from './figures';
import { repAt } from './rep-loop';
import { useColors } from './colors';

type FigureProps = {
  size?: number;
  color?: string;
  weight?: number;
};

function Figure({ d, size = 24, color: given, weight = 1.5 }: FigureProps & { d: string }) {
  const colors = useColors();
  const color = given ?? colors.chalk;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" pointerEvents="none">
      <Path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const pip = (x: number, y: number) => ring(x, y, 0.55) + ring(x, y, 0.2);
const DIE =
  'M16 4 26.4 10v12L16 28 5.6 22V10ZM5.6 10 16 16l10.4-6M16 16v12' +
  [
    [16, 10],
    [8.5, 15],
    [13.1, 23],
    [23.8, 14.5],
    [21.2, 19],
    [18.6, 23.5],
  ]
    .map(([x, y]) => pip(x, y))
    .join('');
export const DieFigure = (p: FigureProps) => <Figure d={DIE} {...p} />;

const ARM =
  'M4 28.5V21C4.6 13.4 13.4 10.2 17.6 15.4C18.4 13.4 18.4 11 17 8.6C14.2 8.4 13.2 4.6 16.2 3.4C18.8 2.4 22.4 2.6 24 4.4C25.6 6.2 25.2 8.4 24.6 10L26.6 18.6C27.6 23 25 26.4 20.6 26.6C15 26.9 9.4 27.6 4 28.5M17 8.6C18.6 8.6 20 7.8 20.6 6.4';
export const ArmFigure = (p: FigureProps) => <Figure d={ARM} {...p} />;

const SAD =
  ring(18, 17.6, 2.6) +
  'M10.5 25.5Q8.5 17.5 15 16.2M10.5 25.5L22 20L23 26M14.6 17L16.5 21.6L22.3 21.9M5 26h22' +
  'M12.5 9.5h11a2.3 2.3 0 0 0 0-4.6a3 3 0 0 0-5.6-1.4a2.5 2.5 0 0 0-4.2 1.9a2.1 2.1 0 0 0-1.2 4.1Z' +
  'M15 11.5v1M18 12v1M21 11.5v1';
export const SadFigure = (p: FigureProps) => <Figure d={SAD} {...p} />;

const JOINTS = [
  [13, 15],
  [27, 15],
  [10, 23],
  [30, 23],
  [9, 30],
  [31, 30],
  [16, 29],
  [24, 29],
  [15, 39],
  [25, 39],
  [14, 48],
  [26, 48],
];
const BONES =
  ring(20, 7, 4.5) +
  'M20 11.5V15' +
  [
    [0, 1],
    [0, 2],
    [2, 4],
    [1, 3],
    [3, 5],
    [0, 6],
    [1, 7],
    [6, 7],
    [6, 8],
    [8, 10],
    [7, 9],
    [9, 11],
  ]
    .map(([a, b]) => `M${JOINTS[a].join(' ')}L${JOINTS[b].join(' ')}`)
    .join('');
export type Fit = 'lost' | 'close' | 'on';
const MISSES: Record<Fit, Partial<Record<number, number[]>>> = {
  lost: [
    [3, -3],
    [-3, 2],
    [4, 3],
    [-4, -3],
    [3, 3],
    [-4, 2],
    [3, 4],
    [-3, -2],
    [5, -1],
    [-3, 3],
    [4, 2],
    [-4, -3],
  ],
  close: { 3: [2.5, -2], 4: [-2.5, 2], 8: [-3, 1.5] },
  on: {},
};

export function TrackedFigure({ fit, width = 48 }: { fit: Fit; width?: number }) {
  const colors = useColors();
  const dot = { lost: colors.faint, close: colors.chalk, on: colors.accent }[fit];
  return (
    <Svg width={width} height={(width * 52) / 40} viewBox="0 0 40 52" pointerEvents="none">
      <Path
        d={BONES}
        fill="none"
        stroke={colors.faint}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {JOINTS.map(([x, y], i) => {
        const [dx, dy] = MISSES[fit][i] ?? [0, 0];
        return <Circle key={i} cx={x + dx} cy={y + dy} r={1.9} fill={dot} />;
      })}
    </Svg>
  );
}

export function CameraScene({ width, off = false }: { width: number; off?: boolean }) {
  const colors = useColors();
  const ink = off ? colors.faint : colors.chalk;
  return (
    <Svg width={width} height={(width * 230) / 358} viewBox="0 0 358 230" pointerEvents="none">
      {!off && (
        <>
          <Path d={CAMERA_SCENE.view} fill={colors.accent} fillOpacity={0.07} />
          <Path
            d={CAMERA_SCENE.edges}
            stroke={colors.accent}
            strokeOpacity={0.55}
            strokeWidth={1.5}
            strokeDasharray="3 6"
            strokeLinecap="round"
          />
        </>
      )}
      <Path d={CAMERA_SCENE.room} stroke={colors.line} strokeWidth={2} strokeLinecap="round" />
      <Rect {...CAMERA_SCENE.phone} fill={colors.surface} stroke={ink} strokeWidth={2} />
      <Circle {...CAMERA_SCENE.lens} fill={off ? colors.faint : colors.accent} />
      {off && (
        <Path d="M300 128 342 170" stroke={colors.warn} strokeWidth={2} strokeLinecap="round" />
      )}
      <Path
        d={still(SCENE_SQUAT)}
        transform={CAMERA_SCENE.figure}
        fill="none"
        stroke={ink}
        strokeWidth={0.48}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MissingVideoScene({ height }: { height: number }) {
  const colors = useColors();
  return (
    <Svg width={(height * 150) / 192} height={height} viewBox="0 0 150 192" pointerEvents="none">
      <Rect
        x={30}
        y={16}
        width={90}
        height={160}
        rx={14}
        fill="none"
        stroke={colors.faint}
        strokeWidth={2}
        strokeDasharray="6 8"
      />
      <Path d="M42 160H108" stroke={colors.line} strokeWidth={2} strokeLinecap="round" />
      <Path
        d={still(SCENE_SQUAT)}
        transform="translate(13.8 71.6) scale(3.4)"
        fill="none"
        stroke={colors.faint}
        strokeWidth={0.55}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M22 168 128 24" stroke={colors.warn} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function DroppedBarScene({ width }: { width: number }) {
  const colors = useColors();
  const still = useReducedMotion();
  const height = (width * 230) / 358;
  const plate = (x: number) => (
    <>
      <Circle cx={x} cy={192} r={18} fill={colors.ground} stroke={colors.accent} strokeWidth={2} />
      <Circle cx={x} cy={192} r={4} fill="none" stroke={colors.accent} strokeWidth={2} />
    </>
  );
  return (
    <View style={{ width, height }} pointerEvents="none">
      <Svg width={width} height={height} viewBox="0 0 358 230">
        <Path d="M10 210H348" stroke={colors.line} strokeWidth={2} strokeLinecap="round" />
        <Path
          d={`${ring(9, 13, HEAD)}M10.3 15.5L13.5 25.4M13.5 25.4L19.5 20.5L25 25.8M10.8 17L6.5 25.8`}
          transform="translate(30 101) scale(4.2)"
          fill="none"
          stroke={colors.chalk}
          strokeWidth={0.48}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M188 184h14M182 196h18"
          stroke={colors.faint}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      </Svg>
      <Animated.View
        className="absolute inset-0"
        style={
          !still && {
            animationName: {
              from: { transform: [{ translateX: (-90 * width) / 358 }] },
              to: { transform: [{ translateX: 0 }] },
            },
            animationDuration: '1.3s',
            animationDelay: '0.3s',
            animationFillMode: 'both',
            animationTimingFunction: 'ease-out',
          }
        }
      >
        <Svg width={width} height={height} viewBox="0 0 358 230">
          <Path d="M214 192H342" stroke={colors.accent} strokeWidth={2} strokeLinecap="round" />
          {plate(236)}
          {plate(320)}
        </Svg>
      </Animated.View>
    </View>
  );
}

export function RestingScene({ width, night = false }: { width: number; night?: boolean }) {
  const colors = useColors();
  return (
    <Floor width={width} night={night} sky="sets">
      <Rect
        x={30}
        y={204}
        width={146}
        height={6}
        rx={3}
        fill={colors.surface}
        stroke={colors.edge}
        strokeWidth={1}
      />
      <Path
        d={`${ring(5, 23.2, HEAD)}M7.6 24.6L17 24.8M8.2 24.4L6.8 19.4L2.6 21.6M17 24.8L22 19.4L26.4 25.6M17 24.8L20.6 21.2L24.6 19`}
        transform="translate(26 101) scale(4.2)"
        fill="none"
        stroke={colors.chalk}
        strokeWidth={0.48}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Bottle />
    </Floor>
  );
}

export function ReadyScene({ width, night = false }: { width: number; night?: boolean }) {
  const colors = useColors();
  return (
    <Floor width={width} night={night} sky="rises">
      <Path
        d={`${ring(16, 4, HEAD)}M16 7L16 17M16 17L13.6 26M16 17L18.4 26M16 9.4L11 3M16 9.4L21 3`}
        transform="translate(48 101) scale(4.2)"
        fill="none"
        stroke={colors.chalk}
        strokeWidth={0.48}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={160} cy={198} r={12} fill={colors.surface} stroke={colors.edge} strokeWidth={1} />
      <Path
        d={`${ring(160, 198, 5)}M160 210H176`}
        fill="none"
        stroke={colors.edge}
        strokeWidth={1}
      />
      <Bottle />
    </Floor>
  );
}

const Bottle = () => {
  const colors = useColors();
  return (
    <>
      <Rect
        x={198}
        y={174}
        width={18}
        height={36}
        rx={5}
        fill="none"
        stroke={colors.faint}
        strokeWidth={1.5}
      />
      <Path
        d="M202 174v-6h10v6"
        fill="none"
        stroke={colors.faint}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
    </>
  );
};

function Floor({
  width,
  night,
  sky,
  children,
}: {
  width: number;
  night: boolean;
  sky: 'sets' | 'rises';
  children: ReactNode;
}) {
  const colors = useColors();
  const still = useReducedMotion();
  const scale = width / 358;
  const height = 230 * scale;
  return (
    <View style={{ width, height }} pointerEvents="none">
      <View className="absolute overflow-hidden" style={{ width, height: 210 * scale }}>
        <Animated.View
          style={
            !still && {
              animationName: night
                ? {
                    from: { opacity: 0, transform: [{ translateY: 24 * scale }] },
                    to: { opacity: 1, transform: [{ translateY: 0 }] },
                  }
                : {
                    from: { transform: [{ translateY: (sky === 'sets' ? -36 : 36) * scale }] },
                    to: { transform: [{ translateY: 0 }] },
                  },
              animationDuration: '1.8s',
              animationDelay: '0.2s',
              animationFillMode: 'both',
              animationTimingFunction: 'ease-out',
            }
          }
        >
          <Svg width={width} height={height} viewBox="0 0 358 230">
            {night ? (
              <>
                <Circle cx={290} cy={64} r={24} fill={colors.accent} />
                <Circle cx={301} cy={56} r={21} fill={colors.ground} />
              </>
            ) : (
              <>
                <Circle cx={284} cy={210} r={54} fill={colors.accent} />
                <Path
                  d="M226 200H342M226 188H342M226 177H342"
                  stroke={colors.ground}
                  strokeWidth={3}
                  strokeLinecap="butt"
                />
              </>
            )}
          </Svg>
        </Animated.View>
      </View>
      <Svg width={width} height={height} viewBox="0 0 358 230">
        {night && (
          <>
            <Circle cx={232} cy={40} r={1.6} fill={colors.soft} />
            <Circle cx={330} cy={112} r={1.6} fill={colors.soft} />
            <Circle cx={196} cy={84} r={1.2} fill={colors.soft} />
          </>
        )}
        {children}
        <Path d="M10 210H348" stroke={colors.line} strokeWidth={2} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

export const ExerciseFigure = ({ exercise, ...p }: FigureProps & { exercise: ExerciseKey }) => (
  <Figure d={still(EXERCISE[exercise].pose)} {...p} />
);

export const moves = (exercise: ExerciseKey) => 'rep' in EXERCISE[exercise];

const PERIOD = 2600;

export function ExerciseMotion({ exercise, ...p }: FigureProps & { exercise: ExerciseKey }) {
  const figure = EXERCISE[exercise];
  const from = Skia.Path.MakeFromSVGString(still(figure.pose));
  const to = 'rep' in figure ? Skia.Path.MakeFromSVGString(still(figure.rep)) : null;
  const mid = 'mid' in figure ? Skia.Path.MakeFromSVGString(still(figure.mid)) : null;
  if (!from || !to) return <ExerciseFigure exercise={exercise} {...p} />;
  return <Moving from={from} to={to} mid={mid} {...p} />;
}

function Moving({
  from,
  to,
  mid,
  size = 24,
  color: given,
  weight = 1.5,
}: FigureProps & { from: SkPath; to: SkPath; mid: SkPath | null }) {
  const colors = useColors();
  const color = given ?? colors.chalk;
  const clock = useClock();
  const path = useDerivedValue(() => {
    const t = repAt(clock.get(), PERIOD);
    if (!mid) return from.interpolate(to, 1 - t) ?? from;
    return (t < 0.5 ? from.interpolate(mid, 1 - 2 * t) : mid.interpolate(to, 2 - 2 * t)) ?? from;
  });
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Group transform={[{ scale: size / 32 }]}>
        <SkiaPath
          path={path}
          style="stroke"
          color={color}
          strokeWidth={weight}
          strokeCap="round"
          strokeJoin="round"
        />
      </Group>
    </Canvas>
  );
}

const KARMA_FIGURE = {
  cheer: {
    at: 60,
    d: `${ring(17, 4, HEAD)}M16.5 7L16 16L17.5 21L17 26M16 16L14.6 21L15 26M16.3 9.5L20.5 4.5M16.3 9.5L12.5 4.5`,
  },
  sit: {
    at: 40,
    d: `${ring(9, 13, HEAD)}M10.3 15.5L13.5 25.4M13.5 25.4L19.5 20.5L25 25.8M10.8 17L6.5 25.8`,
  },
  plank: { at: 20, d: `${ring(27, 17, HEAD)}M24 19.5 4 22M21 20v6h5` },
} as const;

export type KarmaPicture = 'cheer' | 'sit' | 'alone' | 'duel';

const COINS: Record<KarmaPicture, { x: number; n: number }> = {
  cheer: { x: 200, n: 6 },
  sit: { x: 290, n: 3 },
  alone: { x: 200, n: 1 },
  duel: { x: 179, n: 3 },
};

export function KarmaScene({ width, picture }: { width: number; picture: KarmaPicture }) {
  const colors = useColors();
  const figure = (d: string, transform: string) => (
    <Path
      d={d}
      transform={transform}
      fill="none"
      stroke={colors.chalk}
      strokeWidth={0.48}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
  const { x, n } = COINS[picture];
  const coin = picture === 'sit' ? colors.faint : colors.accent;
  const main =
    picture === 'cheer' || picture === 'sit' ? KARMA_FIGURE[picture] : KARMA_FIGURE.plank;
  return (
    <Svg width={width} height={(width * 116) / 358} viewBox="0 100 358 116" pointerEvents="none">
      <Path d="M10 210H348" stroke={colors.line} strokeWidth={2} strokeLinecap="round" />
      {figure(main.d, `translate(${main.at} 101) scale(4.2)`)}
      {picture === 'duel' && figure(KARMA_FIGURE.plank.d, 'translate(338 101) scale(-4.2 4.2)')}
      {picture === 'alone' && (
        <Path
          d="M262 210V150M322 210V150"
          stroke={colors.line}
          strokeWidth={2}
          strokeDasharray="4 6"
          strokeLinecap="round"
        />
      )}
      <G stroke={coin} strokeWidth={2} fill={colors.ground}>
        {Array.from({ length: n }, (_, i) => (
          <Ellipse key={i} cx={x} cy={202 - i * 8} rx={18} ry={5} />
        ))}
      </G>
    </Svg>
  );
}
