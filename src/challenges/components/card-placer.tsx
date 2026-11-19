import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { TextButton } from '@/components/text-button';
import { dark as colors } from '@/theme';
import { keepOn, reelCrop, startPlace, type CardPlace } from '@/challenges/card-place';
import type { Placing } from '@/challenges/shared-clip';

/** Room kept below the video for the hint and the buttons. */
const BELOW = 170;

/**
 * Before a paid share opens Instagram: the take playing, with its live card as it ends over it. As in
 * Instagram's editor, a drag or a pinch anywhere on the screen moves or sizes the card, however small it
 * is; it stays whole on the video. For a Reel the sides a 9:16
 * crop cuts off are dimmed. Share sends it where it was left; Cancel sends nothing.
 */
export function CardPlacer({
  placing: { take, card, video, target },
  onPlace,
  onCancel,
}: {
  placing: Placing;
  onPlace: (place: CardPlace) => void;
  onCancel: () => void;
}) {
  const { width: screen, height: tall } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const player = useVideoPlayer(take, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  // The video as large as fits, its own shape.
  const shape = video.width / video.height;
  const boxWidth = Math.min(screen - 32, (tall - top - bottom - BELOW) * shape);
  const boxHeight = boxWidth / shape;
  const short = Math.min(boxWidth, boxHeight);
  const { width: wide, height: high } = video;
  const { aspect } = card;
  const crop = reelCrop(wide, high);

  const start = startPlace(wide, high, card.natural);
  const x = useSharedValue(start.x);
  const y = useSharedValue(start.y);
  const size = useSharedValue(start.width);
  // Where the card was when a gesture began.
  const from = useSharedValue<CardPlace>(start);
  const remember = () => {
    'worklet';
    from.set({ x: x.get(), y: y.get(), width: size.get() });
  };
  const put = (place: CardPlace) => {
    'worklet';
    const kept = keepOn(place, wide, high, aspect);
    x.set(kept.x);
    y.set(kept.y);
    size.set(kept.width);
  };
  const pan = usePanGesture({
    maxPointers: 1,
    onBegin: remember,
    onUpdate: (e) => {
      const was = from.get();
      put({
        x: was.x + e.translationX / boxWidth,
        y: was.y + e.translationY / boxHeight,
        width: size.get(),
      });
    },
  });
  const pinch = usePinchGesture({
    onBegin: remember,
    onUpdate: (e) => {
      const was = from.get();
      // About its middle: the card grows or shrinks in place.
      const width = was.width * e.scale;
      const grow = ((width - was.width) * short) / 2;
      put({
        x: was.x - grow / boxWidth,
        y: was.y - (grow * aspect) / boxHeight,
        width,
      });
    },
  });
  const gestures = useSimultaneousGestures(pan, pinch);
  const placed = useAnimatedStyle(() => ({
    left: x.get() * boxWidth,
    top: y.get() * boxHeight,
    width: size.get() * short,
    height: size.get() * short * aspect,
  }));

  return (
    // Like Instagram's editor: fingers anywhere on the screen move and size the card, not only on it.
    <GestureDetector gesture={gestures}>
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.ground, paddingTop: top + 12 }]}
        className="items-center"
      >
        <Text className="mb-3 font-label text-xs tracking-widest text-soft">
          {target === 'reel' ? 'PLACE YOUR CARD · REEL' : 'PLACE YOUR CARD · STORY'}
        </Text>
        <View
          accessibilityLabel="Your video with its card. Drag to move the card, pinch to resize it."
          style={{ width: boxWidth, height: boxHeight }}
          className="overflow-hidden rounded-2xl"
        >
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="fill"
            nativeControls={false}
          />
          {target === 'reel' && crop.left > 0 && (
            <>
              <View
                pointerEvents="none"
                className="absolute inset-y-0 left-0 bg-ground/60"
                style={{ width: crop.left * boxWidth }}
              />
              <View
                pointerEvents="none"
                className="absolute inset-y-0 right-0 bg-ground/60"
                style={{ width: (1 - crop.right) * boxWidth }}
              />
            </>
          )}
          <Animated.Image
            source={{ uri: card.uri }}
            resizeMode="stretch"
            style={[{ position: 'absolute' }, placed]}
          />
        </View>
        <Text className="mt-3 font-label text-xs tracking-widest text-soft">
          DRAG TO MOVE · PINCH ANYWHERE TO RESIZE
        </Text>
        <View
          className="absolute inset-x-0 flex-row items-center justify-between gap-4 px-5"
          style={{ bottom: bottom + 16 }}
        >
          <TextButton label="Cancel" color={colors.chalk} onPress={onCancel} />
          <PrimaryButton
            label="Share"
            className="h-14 flex-1"
            onPress={() => onPlace({ x: x.get(), y: y.get(), width: size.get() })}
          />
        </View>
      </View>
    </GestureDetector>
  );
}
