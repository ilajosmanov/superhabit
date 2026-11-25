import { useActorRef, useMachine, useSelector } from '@xstate/react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useRef, useState } from 'react';

import { Screens, useReel } from './reel-player';
import { ReplaySkeleton } from './replay-skeleton';
import { VideoLoading } from './video-loading';
import { ShareMenu } from './share-menu';
import { useStreak } from '@/streak/streak-live';
import { IconButton } from '@/components/icon-button';
import { MissingVideoScene } from '@/components/illustrations';
import { haptic } from '@/components/haptics';
import { EXERCISES } from '@/exercises/registry';
import { Night } from '@/components/colors';
import { dark as colors } from '@/theme';
import { isHold } from '@/challenges/hold';
import { pointAt, weight, type Clip, type Spot } from '@/challenges/reel';
import { replayTrace } from '@/challenges/replay-trace';
import type { CardStats } from '@/challenges/share-card';
import { shareClip, type ShareProblem } from '@/challenges/shared-clip';
import { shareRows } from '@/challenges/share-targets';
import { takeNumber } from '@/account/cloud-video';
import { setShare } from '@/workout/plan/results';

const PROBLEMS: Record<ShareProblem, string> = {
  gone: 'THIS VIDEO IS NO LONGER ON YOUR PHONE',
  make: "COULDN'T MAKE THE CARD · TRY AGAIN",
  download: "COULDN'T GET THIS VIDEO · CHECK YOUR CONNECTION",
  space: 'NOT ENOUGH SPACE ON YOUR PHONE TO SHARE IT',
};

const reelNotice = (unavailable: boolean, lostCloud: boolean) =>
  unavailable
    ? lostCloud
      ? "COULDN'T LOAD THESE VIDEOS · CHECK YOUR CONNECTION"
      : 'THESE VIDEOS ARE NO LONGER ON YOUR PHONE'
    : lostCloud
      ? "SKIPPED A VIDEO THAT WOULDN'T LOAD · CHECK YOUR CONNECTION"
      : null;

export function SessionViewer({
  clips: available,
  sets,
  start,
  onClose,
}: {
  clips: readonly Clip[];
  sets: number;
  start: Spot;
  onClose: (at: Spot) => void;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const trace = useActorRef(replayTrace);
  const {
    clips,
    players,
    front,
    shape,
    length,
    spot,
    go,
    pause,
    progress,
    clock,
    loading,
    unavailable,
    lostCloud,
  } = useReel(available, start, (setId) => trace.send({ type: 'show', setId }));
  const traced = useSelector(trace, (s) => s.context);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [showSkeleton, setShowSkeleton] = useState(true);
  const streak = useStreak();
  const [sharing, send] = useMachine(shareClip);
  const close = () => onClose(spot);
  const last = spot.clip === clips.length - 1;
  const step = (by: 1 | -1) => {
    const clip = Math.max(0, spot.clip + by);
    if (clip !== spot.clip) haptic('select');
    go({ clip, part: 0 });
  };
  const scrub = (x: number) => {
    const to = pointAt(clips, x);
    if (to.clip !== spot.clip) haptic('select');
    go(to, to.into);
  };

  const drag = useSharedValue(0);
  const pan = usePanGesture({
    activeOffsetY: 12,
    failOffsetX: [-24, 24],
    onUpdate: (e) => {
      drag.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      if (!e.canceled && (e.translationY > height * 0.2 || e.velocityY > 1000))
        drag.set(
          withTiming(height, { duration: 180 }, (done) => {
            if (done) scheduleOnRN(close);
          }),
        );
      else drag.set(withSpring(0));
    },
  });
  const backdrop = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, drag.get() / (height * 0.5)),
  }));
  const content = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }] }));

  const { set, result, takes } = clips[spot.clip];
  const take = takes[spot.part];
  const { name } = EXERCISES[result.exercise];
  const hold = isHold(result.exercise);
  const got = hold ? result.heldMs / 1000 : result.reps;
  const rounds = clips.some((clip) => clip.result.round > 1);
  const goal = result.goal.type === 'max' ? '' : `/${result.goal.n}${hold ? 'S' : ''}`;
  const label = `SET ${set + 1} OF ${sets}${rounds ? ` · ROUND ${result.round}` : ''}`;
  const met = setShare(result.goal, got) >= 1;
  const frame =
    shape === null
      ? { ...area, opacity: 0 }
      : shape === 'unread'
        ? area
        : {
            width: Math.min(area.width, area.height * shape),
            height: Math.min(area.height, area.width / shape),
          };
  const number = takeNumber(take);
  const tracedSet = traced.setId === result.id;
  const drawn = tracedSet && number !== null ? traced.takes[number] : null;
  const overlay =
    drawn && typeof shape === 'number'
      ? { take: drawn, box: { videoAspect: shape, width: frame.width, height: frame.height } }
      : null;
  const problem = sharing.context.problem?.path === take ? sharing.context.problem.kind : null;
  const notice = problem ? PROBLEMS[problem] : reelNotice(unavailable, lostCloud);
  const stats: CardStats = {
    set: label,
    exercise: name,
    count: Math.floor(got),
    goal: result.goal.type === 'max' ? undefined : result.goal.n,
    hold,
    met,
    streak: streak.current,
  };
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <Night>
        <GestureHandlerRootView style={StyleSheet.absoluteFill}>
          <Animated.View
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.ground }, backdrop]}
          />
          <GestureDetector gesture={pan}>
            <Animated.View
              style={[{ flex: 1, paddingTop: top + 8, paddingBottom: bottom + 20 }, content]}
            >
              <View className="flex-row justify-between px-4">
                <IconButton icon="close" label="Close" fill={colors.surface} onPress={close} />
                <View className="flex-row gap-2">
                  {tracedSet && traced.takes.some(Boolean) && (
                    <IconButton
                      icon="accessibility_new"
                      label="Skeleton"
                      checked={showSkeleton}
                      color={showSkeleton ? colors.accent : colors.chalk}
                      fill={colors.surface}
                      onPress={() => setShowSkeleton(!showSkeleton)}
                    />
                  )}
                  <ShareMenu
                    label="Send this set"
                    fill={colors.surface}
                    disabled={!sharing.matches('idle')}
                    rows={shareRows(length ?? 0, sharing.context.instagram)}
                    onOpenChange={pause}
                    onPick={(target) => send({ type: 'share', path: take, target, stats })}
                  />
                </View>
              </View>
              <Pressable
                accessibilityRole="adjustable"
                accessibilityLabel="Sets of this session"
                accessibilityValue={{ text: `set ${spot.clip + 1} of ${clips.length} filmed` }}
                accessibilityHint="Tap the right side for the next set, the left for the one before"
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={({ nativeEvent }) => {
                  const by = nativeEvent.actionName === 'increment' ? 1 : -1;
                  if (by === -1 || !last) step(by);
                }}
                onPress={({ nativeEvent }) => {
                  const by = nativeEvent.locationX < width / 3 ? -1 : 1;
                  if (by === 1 && last) close();
                  else step(by);
                }}
                onLongPress={() => pause(true)}
                onPressOut={() => pause(false)}
                className="flex-1 items-center justify-center px-4 py-3"
              >
                <View
                  pointerEvents="none"
                  className="absolute inset-x-4 inset-y-3"
                  onLayout={({ nativeEvent: { layout } }) =>
                    setArea({ width: layout.width, height: layout.height })
                  }
                />
                <View pointerEvents="none" className="overflow-hidden rounded-2xl" style={frame}>
                  <Screens players={players} front={front} fit="contain" />
                  {overlay && showSkeleton && (
                    <ReplaySkeleton
                      take={overlay.take}
                      uri={take}
                      clock={clock}
                      box={overlay.box}
                    />
                  )}
                </View>
                {unavailable ? (
                  <View
                    pointerEvents="none"
                    className="absolute inset-0 items-center justify-center"
                  >
                    <MissingVideoScene height={Math.min(200, area.height / 2)} />
                  </View>
                ) : (
                  (loading || shape === null) && <VideoLoading />
                )}
              </Pressable>
              <View className="gap-3 px-5">
                {notice && (
                  <Text
                    accessibilityLiveRegion="polite"
                    className="font-label text-xs tracking-widest text-soft"
                  >
                    {notice}
                  </Text>
                )}
                <View className="flex-row items-end justify-between gap-4">
                  <View className="shrink gap-1.5">
                    <Text className="font-label text-xs tracking-widest text-soft">{label}</Text>
                    <Text
                      numberOfLines={1}
                      className="font-sans text-3xl font-light tracking-tight text-chalk capitalize"
                    >
                      {name}
                    </Text>
                  </View>
                  <View className="flex-row items-baseline gap-1">
                    <Text
                      className="font-sans text-6xl font-extralight leading-numeral tracking-tighter"
                      style={{
                        color: met ? colors.accent : colors.chalk,
                      }}
                    >
                      {Math.floor(got)}
                    </Text>
                    <Text className="font-label text-xs tracking-widest text-soft">{goal}</Text>
                  </View>
                </View>
                <SetBar clips={clips} now={spot.clip} progress={progress} onScrub={scrub} />
              </View>
            </Animated.View>
          </GestureDetector>
        </GestureHandlerRootView>
      </Night>
    </Modal>
  );
}

function SetBar({
  clips,
  now,
  progress,
  onScrub,
}: {
  clips: readonly Clip[];
  now: number;
  progress: SharedValue<number>;
  onScrub: (x: number) => void;
}) {
  const width = useRef(1);
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-8, 8],
    failOffsetY: [-12, 12],
    onBegin: (e) => onScrub(e.x / width.current),
    onUpdate: (e) => onScrub(e.x / width.current),
  });
  return (
    <GestureDetector gesture={pan}>
      <View
        importantForAccessibility="no-hide-descendants"
        onLayout={({ nativeEvent }) => {
          width.current = nativeEvent.layout.width;
        }}
        className="h-12 flex-row items-center gap-0.75"
      >
        {clips.map((clip, i) => (
          <Segment
            key={i}
            weight={weight(clip)}
            state={i < now ? 'past' : i === now ? 'now' : 'next'}
            progress={progress}
          />
        ))}
      </View>
    </GestureDetector>
  );
}

function Segment({
  weight,
  state,
  progress,
}: {
  weight: number;
  state: 'past' | 'now' | 'next';
  progress: SharedValue<number>;
}) {
  const fill = useAnimatedStyle(() => ({
    width: `${(state === 'past' ? 1 : state === 'now' ? progress.get() : 0) * 100}%`,
  }));
  return (
    <View
      className="overflow-hidden rounded-full bg-chalk/25"
      style={{ flex: weight, height: state === 'now' ? 6 : 4 }}
    >
      <Animated.View className="h-full bg-chalk" style={fill} />
    </View>
  );
}
