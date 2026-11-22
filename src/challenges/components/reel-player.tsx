import { CircularProgressIndicator, Host } from '@expo/ui/jetpack-compose';
import { useActorRef, useSelector } from '@xstate/react';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useSharedValue, withTiming } from 'react-native-reanimated';

import { useState } from 'react';

import type { Clip, Spot } from '@/challenges/reel';
import { openReel, reelPlayback } from '@/challenges/reel-playback';
import { playSource } from '@/account/cloud-video';

export const OVER_VIDEO = 'rgba(13,14,11,0.7)';
const ON_VIDEO = 'rgba(255,255,255,0.85)';
const SPINNER_AFTER_MS = 300;
const REPORT_S = 0.1;

export function useReel(clips: readonly Clip[], start: Spot) {
  const [source] = useState(() => openReel(clips, start));
  const setup = (play: boolean) => (p: VideoPlayer) => {
    p.muted = true;
    p.timeUpdateEventInterval = REPORT_S;
    if (play) p.play();
  };
  const players = [
    useVideoPlayer(playSource(source.first), setup(true)),
    useVideoPlayer(playSource(source.next), setup(false)),
  ] as const;
  const progress = useSharedValue(0);
  const reel = useActorRef(reelPlayback, {
    input: {
      clips: source.clips,
      players,
      start: source.start,
      onProgress: (along, glide) =>
        progress.set(
          glide ? withTiming(along, { duration: REPORT_S * 1000, easing: Easing.linear }) : along,
        ),
    },
  });
  const statuses = [
    useEvent(players[0], 'statusChange', { status: players[0].status }),
    useEvent(players[1], 'statusChange', { status: players[1].status }),
  ];
  const spot = useSelector(reel, (s) => s.context.spot);
  const front = useSelector(reel, (s) => s.context.front);
  const shape = useSelector(reel, (s) => s.context.shapes[s.context.front]);
  const length = useSelector(reel, (s) => s.context.lengths[s.context.front]);
  const unavailable = useSelector(reel, (s) => s.matches('unavailable'));
  const lostCloud = useSelector(reel, (s) => s.context.lostCloud);
  const go = (to: Spot, along = 0) => reel.send({ type: 'go', to, along });
  const pause = (held: boolean) => reel.send({ type: held ? 'hold' : 'release' });
  return {
    clips: source.clips,
    players,
    front,
    shape,
    length,
    spot,
    go,
    pause,
    progress,
    loading: statuses[front]?.status === 'loading',
    unavailable,
    lostCloud,
  };
}

export function Loading() {
  return (
    <Animated.View
      entering={FadeIn.delay(SPINNER_AFTER_MS)}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.center]}
      accessibilityLabel="Loading the video"
    >
      <Host matchContents>
        <CircularProgressIndicator color={ON_VIDEO} />
      </Host>
    </Animated.View>
  );
}

export function Screens({
  players,
  front,
  fit,
}: {
  players: readonly [VideoPlayer, VideoPlayer];
  front: number;
  fit: 'contain' | 'cover';
}) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {players.map((player, i) => (
        <VideoView
          key={i}
          player={player}
          style={[StyleSheet.absoluteFill, { opacity: i === front ? 1 : 0 }]}
          contentFit={fit}
          nativeControls={false}
          surfaceType="textureView"
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
