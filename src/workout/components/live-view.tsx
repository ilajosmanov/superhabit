import { Text, View } from 'react-native';
import { t } from 'i18next';

import { Caption, Clock, CloseButton, Frame, MuteButton } from './controls';
import { Countdown } from './countdown';
import type { PlatterProps } from './platter-header';
import { SetPlatter } from './set-platter';

export function LiveView(props: PlatterProps) {
  const { view, landscape, onPause, onToggleVoice } = props;
  const { countdown } = view;
  if (countdown !== null)
    return <Countdown view={{ ...view, countdown }} landscape={landscape} onPause={onPause} />;
  const paused = view.stage === 'paused';
  const close = <CloseButton onPress={onPause} label={t('workout:pauseLabel')} />;
  const clock = (
    <Clock
      recording={view.recording}
      waiting={view.waiting && !view.started}
      lowSpace={view.lowSpace}
    />
  );

  return (
    <>
      {paused && <View className="absolute inset-0 bg-ground/60" />}
      <Frame landscape={landscape}>
        <View className="flex-1 justify-between">
          {paused ? (
            <View />
          ) : landscape ? (
            <View className="flex-row items-center gap-2 self-start">
              {close}
              {clock}
            </View>
          ) : (
            <View className="flex-row items-center justify-between">
              {close}
              {clock}
              <MuteButton muted={view.muted} onPress={onToggleVoice} />
            </View>
          )}
          {paused && (
            <View className="items-center gap-2.5">
              <Text
                accessibilityRole="header"
                className="font-sans text-6xl font-extralight leading-numeral tracking-tight text-chalk"
              >
                {t('workout:live.paused')}
              </Text>
              <Text className="font-label text-xs font-medium tracking-widest text-soft">
                {t('workout:live.notCounting')}
              </Text>
            </View>
          )}
          <View className={landscape ? 'items-start' : 'items-center'}>
            {view.caption && <Caption text={view.caption} muted={view.muted} />}
          </View>
        </View>
        <SetPlatter {...props} />
      </Frame>
    </>
  );
}
