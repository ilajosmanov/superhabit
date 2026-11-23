import { useSelector } from '@xstate/react';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { useSession } from './session-state';

import { elapsedSeconds, heldSeconds } from '@/workout/session/session-view';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { Icon } from '@/components/icon';
import { mss } from '@/lib/duration';
import { PrimaryButton } from '@/components/primary-button';
import { TextButton } from '@/components/text-button';
import { dark as colors } from '@/theme';
import { setLabel, type PlatterProps } from './platter-header';
import { RepCount } from './rep-count';
import { RepStrip } from './rep-strip';

export function PausedSet(props: PlatterProps) {
  const { view, landscape, onResume, onRestart, onEnd } = props;
  const session = useSession();
  const elapsedS = useSelector(session, elapsedSeconds);
  const heldS = useSelector(session, heldSeconds);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Text
        numberOfLines={1}
        className="shrink font-label text-xs font-medium tracking-widest text-muted"
      >
        {setLabel(view)} · {mss(elapsedS)}
      </Text>
      <View className="flex-row items-end justify-between">
        <RepCount
          reps={view.unit === 'seconds' ? heldS : view.reps}
          target={view.unit === 'seconds' ? view.goalS : view.target}
          unit={view.unit}
          size={landscape ? 'sm' : 'md'}
        />
        {view.gauge && view.attempts.length > 0 && (
          <View className="items-end gap-1.5 pb-2">
            <RepStrip attempts={view.attempts} gauge={view.gauge} bar={9} />
            <Text className="font-label text-xs tracking-widest text-muted">
              {t('workout:paused.thisSet')}
            </Text>
          </View>
        )}
      </View>
      {view.broken && (
        <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
          <Icon
            name={view.broken === 'camera' ? 'videocam_off' : 'error'}
            size={18}
            color={colors.warn}
          />
          <Text className="flex-1 font-sans text-sm text-chalk">
            {view.broken === 'camera'
              ? t('workout:paused.cameraStopped')
              : t('workout:paused.trackingFailed')}
          </Text>
        </View>
      )}
      <View className={landscape ? 'mt-auto gap-1.5' : 'mt-2 gap-2'}>
        {view.broken !== 'tracking' && (
          <PrimaryButton
            onPress={onResume}
            label={
              view.broken === 'camera' ? t('workout:paused.tryCamera') : t('workout:paused.resume')
            }
            className={landscape ? 'h-11' : 'h-13'}
          />
        )}
        {!view.broken && (
          <TextButton
            onPress={() => (view.started ? setAsking(true) : onRestart())}
            label={t('workout:paused.restartSet')}
            wide
          />
        )}
        <TextButton label={t('workout:endWorkout')} onPress={onEnd} wide />
      </View>
      {asking && (
        <ConfirmDialog
          title={t('workout:paused.restartTitle')}
          text={t('workout:paused.restartText')}
          action={t('workout:paused.restart')}
          onConfirm={() => {
            setAsking(false);
            onRestart();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
