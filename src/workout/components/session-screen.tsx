import { shallowEqual, useActorRef, useSelector } from '@xstate/react';
import { uuid } from 'expo';
import { usePreventRemove } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ReactNode } from 'react';
import { Linking, Text, useWindowDimensions, View } from 'react-native';
import {
  CommonResolutions,
  useCameraPermission,
  useVideoOutput,
  type CameraRef,
} from 'react-native-vision-camera';
import { t } from 'i18next';

import { BetweenSets } from './between-sets';
import { CameraPermission } from './camera-permission';
import { LiveView } from './live-view';
import { SessionState } from './session-state';
import { RecoverOpenWorkout } from './recover-prompt';
import { RestView } from './rest-view';
import { useSlidIn } from './slid-in';
import { Night } from '@/components/colors';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { saveFailed } from '@/components/save-failed';
import type { LogTarget } from '@/workout/store';
import type { Challenge } from '@/workout/plan/plan';
import { usePoseOverlay } from '@/workout/pose/overlay';
import { PoseCamera } from '@/workout/pose/pose-camera';
import { workoutSession } from '@/workout/session/session';
import type { ActorRefFrom } from 'xstate';
import { sessionLayout, sessionView, type SessionView } from '@/workout/session/session-view';

function Centered({ text }: { text: string }) {
  return (
    <Night>
      <View className="flex-1 items-center justify-center bg-ground p-6">
        <Text className="text-center font-sans text-chalk">{text}</Text>
      </View>
    </Night>
  );
}

export function SessionGate({
  openWorkout,
  waiting = false,
  children,
  onLeave,
}: {
  onLeave: () => void;
  openWorkout: { id: string } | null;
  waiting?: boolean;
  children: (workoutId: string) => ReactNode;
}) {
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const [workoutId] = useState(() => uuid.v4());
  const left = openWorkout?.id !== workoutId ? openWorkout : null;
  const slidIn = useSlidIn();
  const blank = (
    <Night>
      <View className="flex-1 bg-ground" />
    </Night>
  );
  if (waiting) return blank;
  if (left) {
    return (
      <Night>
        <View className="flex-1 bg-ground">
          <RecoverOpenWorkout key={left.id} workoutId={left.id} />
        </View>
      </Night>
    );
  }
  if (!hasPermission) {
    return (
      <Night>
        <CameraPermission
          onLeave={onLeave}
          canAsk={canRequestPermission}
          onAsk={() => void (canRequestPermission ? requestPermission() : Linking.openSettings())}
        />
      </Night>
    );
  }
  if (!slidIn) return blank;
  return children(workoutId);
}

type Props = {
  workoutId: string;
  challenge: Challenge | null;
  day: number;
  target: LogTarget;
  start: Date;
  done: (page: { view: SessionView; challenge: Challenge; onClose: () => void }) => ReactNode;
  onLeave: () => void;
};

export function SessionScreen({ challenge, ...props }: Props) {
  if (!challenge) return <Centered text={t('workout:noSuchChallenge')} />;
  return <Session challenge={challenge} {...props} />;
}

function Session({
  workoutId,
  challenge,
  day,
  target,
  start,
  done,
  onLeave,
}: Props & { challenge: Challenge }) {
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const camera = useRef<CameraRef>(null);
  const { joints, highlight, angle, lowest, onPose } = usePoseOverlay(camera);
  const video = useVideoOutput({
    targetResolution: CommonResolutions.HD_16_9,
    targetBitRate: 2_500_000,
    enableAudio: false,
  });
  const session = useActorRef(workoutSession, {
    input: { challenge, day, workoutId, target, start, video, onPose, onFailure: saveFailed },
  });
  const landmarker = useSelector(session, (s) => s.context.landmarker);
  const view = useSelector(session, sessionLayout, shallowEqual);
  const leaving = view.left;
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const allowLeave = usePreventRemove(
    !leaving && (view.stage !== 'finished' || view.counted),
    ({ repeat }) => {
      if (view.stage === 'counting' || view.stage === 'countdown') session.send({ type: 'pause' });
      else if (view.stage === 'paused') session.send({ type: 'end' });
      else if (view.stage === 'finished') setAsking(() => repeat);
    },
  );
  const onDone = () =>
    session.send({
      type: 'save',
      onLeave: () => {
        allowLeave();
        onLeave();
      },
    });

  const send =
    (
      type:
        | 'pause'
        | 'resume'
        | 'restart'
        | 'end'
        | 'next'
        | 'toggleVoice'
        | 'toggleSkeleton'
        | 'flipCamera'
        | 'cameraReady'
        | 'videoLost'
        | 'cameraFailed',
    ) =>
    () =>
      session.send({ type });
  const tone = view.waiting ? 'idle' : view.flash === 'noRep' ? 'noRep' : 'live';

  return (
    <SessionState value={session}>
      <View className="flex-1">
        <StatusBar hidden />
        <Night>
          <View className="absolute inset-0 bg-ground">
            {!(view.stage === 'finished' && view.final) && (
              <PoseCamera
                key={view.cameraTry}
                cameraRef={camera}
                landmarker={landmarker}
                isActive={view.stage !== 'finished'}
                joints={joints}
                highlight={highlight}
                tone={tone}
                video={view.filming ? video : undefined}
                camera={view.camera}
                showSkeleton={view.skeleton}
                onReady={send('cameraReady')}
                onVideoLost={send('videoLost')}
                onCameraFailed={send('cameraFailed')}
              />
            )}
            {view.stage === 'finished' ? null : view.stage === 'resting' ? (
              <RestView
                view={view}
                landscape={landscape}
                onContinue={send('next')}
                onEnd={send('end')}
              />
            ) : view.stage === 'switching' ? (
              <BetweenSets
                view={view}
                landscape={landscape}
                onContinue={send('next')}
                onEnd={send('end')}
              />
            ) : (
              <LiveView
                view={view}
                landscape={landscape}
                angle={angle}
                lowest={lowest}
                onPause={send('pause')}
                onEndSet={send('next')}
                onResume={send('resume')}
                onRestart={send('restart')}
                onEnd={send('end')}
                onToggleVoice={send('toggleVoice')}
                onToggleSkeleton={send('toggleSkeleton')}
                onFlipCamera={send('flipCamera')}
              />
            )}
            {asking && (
              <ConfirmDialog
                title={t('workout:discard.title')}
                text={t('workout:discard.text')}
                action={t('workout:discard.action')}
                onConfirm={() => {
                  setAsking(null);
                  session.send({ type: 'discard', onLeave: asking });
                }}
                onCancel={() => setAsking(null)}
              />
            )}
          </View>
        </Night>
        {view.stage === 'finished' && (
          <Finished session={session} challenge={challenge} onDone={onDone} done={done} />
        )}
      </View>
    </SessionState>
  );
}

function Finished({
  session,
  challenge,
  onDone,
  done,
}: {
  session: ActorRefFrom<typeof workoutSession>;
  challenge: Challenge;
  onDone: () => void;
  done: Props['done'];
}) {
  const view = useSelector(session, sessionView, shallowEqual);
  return done({ view, challenge, onClose: onDone });
}
