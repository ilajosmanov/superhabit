import * as Sentry from '@sentry/react-native';
import { useActorRef, useSelector } from '@xstate/react';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { StyleSheet } from 'react-native';
import { Easing, useSharedValue, withTiming } from 'react-native-reanimated';

import { useRef, useState } from 'react';

import type { Clip, Spot } from '@/challenges/reel';
import { openReel, reelPlayback } from '@/challenges/reel-playback';
import type { Report } from '@/challenges/video-clock';
import { playSource } from '@/account/cloud-video';

export const OVER_VIDEO = 'rgba(13,14,11,0.7)';
const REPORT_S = 0.1;

export function useReel(clips: readonly Clip[], start: Spot, onSet?: (setId: string) => void) {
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
  const clock = useSharedValue<Report | null>(null);
  const reports = useRef(0);
  const reel = useActorRef(
    reelPlayback,
    {
      input: {
        clips: source.clips,
        players,
        start: source.start,
        onProgress: (along, glide) =>
          progress.set(
            glide ? withTiming(along, { duration: REPORT_S * 1000, easing: Easing.linear }) : along,
          ),
        onClock: (report) => clock.set(report && { ...report, n: ++reports.current }),
      },
    },
    onSet && (({ context: { clips, spot } }) => onSet(clips[spot.clip].result.id)),
  );
  const spot = useSelector(reel, (s) => s.context.spot);
  const front = useSelector(reel, (s) => s.context.front);
  const shape = useSelector(reel, (s) => s.context.shapes[s.context.front]);
  const length = useSelector(reel, (s) => s.context.lengths[s.context.front]);
  const unavailable = useSelector(reel, (s) => s.matches('unavailable'));
  const lostCloud = useSelector(reel, (s) => s.context.lostCloud);
  const loading = useSelector(reel, (s) => s.context.waiting[s.context.front]);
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
    clock,
    loading,
    unavailable,
    lostCloud,
  };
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
    <Sentry.Mask style={StyleSheet.absoluteFill} pointerEvents="none">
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
    </Sentry.Mask>
  );
}
