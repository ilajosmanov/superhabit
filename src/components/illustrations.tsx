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
import Svg, { Circle, Path, Rect } from 'react-native-svg';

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
  /** Stroke width on the 32 grid. */
  weight?: number;
};

/**
 * Our own pictures, drawn as 1.5px lines on a 32 grid: an exercise's figure, the surprise die and the empty
 * day. Icons
 * are Material Symbols (`Icon`); only what no icon set has is drawn here.
 * SVG, not Skia: a Skia canvas is its own GPU surface and blinks when a tab re-attaches.
 */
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
/** A die seen from its corner: one pip on top, two left, three right. */
export const DieFigure = (p: FigureProps) => <Figure d={DIE} {...p} />;

const SAD =
  ring(18, 17.6, 2.6) +
  // Back, legs, the arm round the knees, floor; then the cloud and its rain.
  'M10.5 25.5Q8.5 17.5 15 16.2M10.5 25.5L22 20L23 26M14.6 17L16.5 21.6L22.3 21.9M5 26h22' +
  'M12.5 9.5h11a2.3 2.3 0 0 0 0-4.6a3 3 0 0 0-5.6-1.4a2.5 2.5 0 0 0-4.2 1.9a2.1 2.1 0 0 0-1.2 4.1Z' +
  'M15 11.5v1M18 12v1M21 11.5v1';
/** Someone hunched over their knees under a rain cloud: a day with no sets. */
export const SadFigure = (p: FigureProps) => <Figure d={SAD} {...p} />;

// A body seen from the front on a 40 × 52 grid: shoulders, elbows, wrists, hips, knees, ankles.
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
// How far each joint's dot lands from the joint.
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

/**
 * A body with the camera's joint dots on it, `fit` saying how well they landed: scattered (`lost`), a few
 * off (`close`), every dot on its joint in amber (`on`). The workout check-in's three answers.
 */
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

/**
 * The session's set-up, drawn wide (358 × 230): a phone leaning on the wall, its camera's view reaching
 * someone squatting. `off`: the camera is dark (no view, the lens struck through, everything dimmed).
 */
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

/**
 * Something broke, drawn wide (358 × 230) like `CameraScene`: someone sitting on the floor, the barbell
 * rolled away. It rolls in once unless the phone asks for less motion.
 */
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

/**
 * Every challenge for today is done, drawn wide like `CameraScene`: someone lying on a mat, hands behind the
 * head, under a setting sun or, at `night`, a crescent moon.
 */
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

/**
 * Nothing planned yet, `RestingScene`'s morning: someone standing with arms up, stretching, beside a
 * rolled-up mat, as the sun rises (or the moon, at `night`).
 */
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
      {/* The mat rolled up: its roll and the turn inside. */}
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

/**
 * The floor the scenes stand on, 358 × 230, and the sky over it: the sun, or at `night` a crescent moon
 * among stars. Once on mount the sun sinks or rises into place (the moon always rises), unless the phone
 * asks for less motion. `children` draw on top, before the floor line.
 */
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
      {/* The sky above the floor clips the sun, and stays put while the sun moves inside it. */}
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

/** Whether the exercise has a second pose, so `ExerciseMotion` can play it. */
export const moves = (exercise: ExerciseKey) => 'rep' in EXERCISE[exercise];

const PERIOD = 2600;

// Skia, not animated SVG props: Reanimated pushes animated SVG props through React Native's view tree
// every frame, and on a back swipe that tore the page's content down before the screen slid out (only the
// header left with it). A Skia canvas reads the shared value itself and never touches the tree, yet any
// running frame loop still does it now and then (3 swipes in 20), even when unmounted on blur: that is
// the same commit as the pop. So it plays only when asked.
/**
 * The figure doing one rep, over and over: a frame clock in a shared value, drawn by Skia on the UI
 * thread, no effect or timer. It ignores the reduced-motion setting: a caller that plays it unasked
 * (`Waiting`) shows `ExerciseFigure` instead when the phone asks for less motion.
 */
export function ExerciseMotion({ exercise, ...p }: FigureProps & { exercise: ExerciseKey }) {
  const figure = EXERCISE[exercise];
  // Both ends parse to the same verbs, so Skia can blend them point by point.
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
  // `interpolate` weighs the path it is called on: 1 = itself, 0 = the argument.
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
