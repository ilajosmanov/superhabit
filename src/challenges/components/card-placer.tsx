import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  Pressable as GesturePressable,
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/icon-button';
import { SwitchRow } from '@/components/switch-row';
import { dark as colors, lit } from '@/theme';
import { keepOn, reelCrop, startPlace, type CardPlace } from '@/challenges/card-place';
import type { Placing } from '@/challenges/shared-clip';

const AROUND = 300;

export function CardPlacer({
  placing: { take, card, video, target },
  making,
  onShare,
  onCancel,
}: {
  placing: Placing;
  making: number | null;
  onShare: (place: CardPlace | null) => void;
  onCancel: () => void;
}) {
  const [stats, setStats] = useState(true);
  const moving = stats && making === null;
  const { width: screen, height: tall } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const player = useVideoPlayer(take, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  const shape = video.width / video.height;
  const boxWidth = Math.min(screen - 32, (tall - top - bottom - AROUND) * shape);
  const boxHeight = boxWidth / shape;
  const short = Math.min(boxWidth, boxHeight);
  const { width: wide, height: high } = video;
  const { aspect } = card;
  const crop = reelCrop(wide, high);

  const start = startPlace(wide, high, card.natural);
  const x = useSharedValue(start.x);
  const y = useSharedValue(start.y);
  const size = useSharedValue(start.width);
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
    enabled: moving,
    cancelsJSResponder: false,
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
    enabled: moving,
    cancelsJSResponder: false,
    onBegin: remember,
    onUpdate: (e) => {
      const was = from.get();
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

  const where = target === 'reel' ? 'Reel' : 'Story';

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.ground }]}>
      <GestureDetector gesture={gestures}>
        <View className="flex-1 items-center" style={{ paddingTop: top + 8 }}>
          <View className="mb-3 w-full flex-row items-center justify-between px-4">
            <IconButton icon="close" label="Cancel" fill={colors.surface} onPress={onCancel} />
            <Text className="font-label text-xs tracking-widest text-soft">
              {`INSTAGRAM ${where.toUpperCase()}`}
            </Text>
            <View className="size-12" />
          </View>
          <View
            accessibilityLabel={
              stats
                ? 'Your video with its live stats. Drag to move them, pinch to resize them.'
                : 'Your video, without stats.'
            }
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
            {stats && (
              <Animated.Image
                source={{ uri: card.uri }}
                resizeMode="stretch"
                style={[{ position: 'absolute' }, placed]}
              />
            )}
          </View>
          <Text className="mt-3 font-label text-xs tracking-widest text-soft">
            {making !== null
              ? `MAKING THE VIDEO · ${Math.round(making * 100)}%`
              : stats
                ? 'DRAG TO MOVE · PINCH TO RESIZE'
                : ' '}
          </Text>
        </View>
      </GestureDetector>
      <View
        className="gap-5 rounded-t-3xl bg-surface px-5 pt-5"
        style={{ paddingBottom: bottom + 16 }}
      >
        <SwitchRow
          label="Live stats"
          note="Your count, running with the video"
          value={stats}
          onChange={setStats}
          disabled={making !== null}
        />
        <ShareButton
          label={making !== null ? 'Making the video…' : `Share to ${where}`}
          disabled={making !== null}
          onPress={() => onShare(stats ? { x: x.get(), y: y.get(), width: size.get() } : null)}
        />
      </View>
    </View>
  );
}

// shortcut: RNGH's Pressable, not our PrimaryButton: after the card is dragged, RNGH 3.3 hands React Native
// the next release ~105 dp off and RN's Pressable drops that tap; back to PrimaryButton once a drag then a
// single tap starts Share on Android with it.
function ShareButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <View className="h-15 overflow-hidden rounded-full" style={{ opacity: disabled ? 0.5 : 1 }}>
      <GesturePressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        android_ripple={{ color: `${colors.ink}29` }}
        style={({ pressed }) => [
          {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 16,
            backgroundColor: colors.accent,
            opacity: process.env.EXPO_OS === 'ios' && pressed ? 0.7 : 1,
          },
          lit,
        ]}
      >
        <Text numberOfLines={1} className="font-sans text-lg font-semibold tracking-tight text-ink">
          {label}
        </Text>
      </GesturePressable>
    </View>
  );
}
