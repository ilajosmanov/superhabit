import { useMachine } from '@xstate/react';
import { useEvent } from 'expo';
import type { VideoPlayer } from 'expo-video';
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
import { useRef } from 'react';

import { OVER_VIDEO, Screens, useReel } from './reel-player';
import { CardPlacer } from './card-placer';
import { ShareMenu } from './share-menu';
import { useAccount } from '@/account/account-live';
import { useStreak } from '@/streak/streak-live';
import { IconButton } from '@/components/icon-button';
import { haptic } from '@/components/haptics';
import { EXERCISES } from '@/exercises/registry';
import { Night } from '@/components/colors';
import { dark as colors } from '@/theme';
import { isHold } from '@/challenges/hold';
import { pointAt, weight, type Clip, type Spot } from '@/challenges/reel';
import type { SetGot } from '@/challenges/live-count';
import type { CardStats } from '@/challenges/share-card';
import { shareClip } from '@/challenges/shared-clip';
import { shareRows, type ShareTarget } from '@/challenges/share-targets';
import { setShare } from '@/workout/plan/results';

/**
 * Full screen, like stories: the sets back to back from `start`, which set is on and what it got, and the
 * session as one bar, a segment per set. Tap the right of the picture for the next set (on the last, it
 * closes), the left for the one before; hold to pause; tap or drag the bar to move through the whole
 * session. Swipe down (or back, or ✕) closes it, handing back where it was.
 */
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
  const { clips, players, front, shown, spot, go, progress } = useReel(available, start, onClose);
  const { paid } = useAccount();
  const streak = useStreak();
  // Closing the viewer stops it, which cancels a video still being made.
  const [sharing, send] = useMachine(shareClip);
  const close = () => onClose(spot);
  const last = spot.clip === clips.length - 1;
  // Stories: the next set, or the one before; on the first set, back to its start.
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
    activeOffsetY: 12, // downward drags only
    failOffsetX: [-24, 24], // sideways moves stay with the bar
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
  // What the stats card that goes with a share says.
  const stats: CardStats = {
    set: label,
    exercise: name,
    count: Math.floor(got),
    goal: result.goal.type === 'max' ? undefined : result.goal.n,
    hold,
    met,
    streak: streak.current,
  };
  // The same as saved, for a paid share's count running with the video.
  const saved: SetGot = {
    exercise: result.exercise,
    amount: hold ? result.heldMs : result.reps,
    goal: stats.goal,
    met,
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
      {/* Video is watched in the dark in either theme. */}
      {/* A Modal is its own native root on Android: gestures need their own root view. */}
      <Night>
        <GestureHandlerRootView style={StyleSheet.absoluteFill}>
          <Animated.View
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.ground }, backdrop]}
          />
          <GestureDetector gesture={pan}>
            <Animated.View style={[{ flex: 1, paddingTop: top, paddingBottom: bottom }, content]}>
              <Pressable
                accessibilityRole="adjustable"
                accessibilityLabel="Sets of this session"
                accessibilityValue={{ text: `set ${spot.clip + 1} of ${clips.length} filmed` }}
                accessibilityHint="Tap the right side for the next set, the left for the one before"
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={({ nativeEvent }) => {
                  const by = nativeEvent.actionName === 'increment' ? 1 : -1;
                  // A screen reader stays on the last set: ✕ closes.
                  if (by === -1 || !last) step(by);
                }}
                // Past the last set, like stories, it closes.
                onPress={({ nativeEvent }) => {
                  const by = nativeEvent.locationX < width / 3 ? -1 : 1;
                  if (by === 1 && last) close();
                  else step(by);
                }}
                // Paused for as long as the finger stays down.
                onLongPress={() => shown.pause()}
                onPressOut={() => shown.play()}
                className="flex-1"
              >
                <Screens players={players} front={front} fit="contain" />
              </Pressable>
              <View
                className="absolute inset-x-0 flex-row justify-between px-4"
                style={{ top: top + 8 }}
              >
                <IconButton icon="close" label="Close" fill={OVER_VIDEO} onPress={close} />
                <ShareButton
                  // A new take starts from its own player's length, not the last take's.
                  key={take}
                  player={shown}
                  instagram={sharing.context.instagram}
                  disabled={!sharing.matches('idle')}
                  onShare={(target, seconds) =>
                    send({
                      type: 'share',
                      path: take,
                      seconds,
                      marked: !paid,
                      target,
                      stats,
                      got: saved,
                    })
                  }
                />
              </View>
              {((sharing.matches('making') && sharing.context.copying) ||
                sharing.matches('reading') ||
                sharing.context.problem) && (
                // The machine announces making and failing; a screen reader can still read the percent here.
                <Text
                  className="absolute right-5 font-label text-xs tracking-widest text-soft"
                  style={{ top: top + 64 }}
                >
                  {sharing.context.problem === 'gone'
                    ? 'THIS VIDEO IS NO LONGER ON YOUR PHONE'
                    : sharing.context.problem === 'make'
                      ? "COULDN'T MAKE THE VIDEO · TRY AGAIN"
                      : sharing.matches('reading')
                        ? 'READYING YOUR CARD'
                        : `MAKING THE VIDEO · ${Math.round(sharing.context.done * 100)}%`}
                </Text>
              )}
              <View
                className="absolute inset-x-0 gap-4 px-5 pt-16"
                style={{
                  bottom: 0,
                  paddingBottom: bottom + 28,
                  backgroundImage: `linear-gradient(180deg, transparent 0%, ${colors.ground}D9 45%)`,
                }}
              >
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
          {sharing.matches('placing') && sharing.context.placing && (
            <CardPlacer
              placing={sharing.context.placing}
              onPlace={(place) => send({ type: 'place', place })}
              onCancel={() => send({ type: 'cancel' })}
            />
          )}
        </GestureHandlerRootView>
      </Night>
    </Modal>
  );
}

/**
 * Where the take on screen can go: Instagram (when it is on the phone) or the share sheet, from a menu. Its
 * length comes from the player showing it, and again when that player loads it (a jump lands before it has).
 */
function ShareButton({
  player,
  instagram,
  disabled,
  onShare,
}: {
  player: VideoPlayer;
  instagram: boolean;
  disabled: boolean;
  onShare: (target: ShareTarget, seconds: number) => void;
}) {
  // Until it loads one, the player's length: a take swapped onto the screen was loaded while it waited.
  const duration = useEvent(player, 'sourceLoad')?.duration ?? player.duration;
  return (
    <ShareMenu
      label="Send this set"
      fill={OVER_VIDEO}
      disabled={disabled}
      rows={shareRows(duration, instagram)}
      onPick={(target) => onShare(target, duration)}
    />
  );
}

/**
 * The session as one bar: a segment per filmed set, as wide as the set ran. Sets before `now` are full,
 * `now` fills with `progress`. Tap or drag along it to scrub through the whole session, with a tick per
 * set crossed, like the day strip.
 */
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
    // Sideways only: a drag that goes down first is the swipe that closes.
    activeOffsetX: [-8, 8],
    failOffsetY: [-12, 12],
    // On touch down, so a tap jumps without waiting for a drag.
    onBegin: (e) => onScrub(e.x / width.current),
    onUpdate: (e) => onScrub(e.x / width.current),
  });
  return (
    <GestureDetector gesture={pan}>
      {/* Touch only: the video above is the same control for TalkBack, with its actions. 48dp to grab. */}
      <View
        importantForAccessibility="no-hide-descendants"
        onLayout={({ nativeEvent }) => {
          width.current = nativeEvent.layout.width;
        }}
        className="h-12 flex-row items-center gap-0.75"
      >
        {clips.map((clip, i) => (
          // Clips don't reorder.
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
      // The playing set's segment stands out a little, like the selected day on the day strip.
      style={{ flex: weight, height: state === 'now' ? 6 : 4 }}
    >
      <Animated.View className="h-full bg-chalk" style={fill} />
    </View>
  );
}
