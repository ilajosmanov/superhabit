import { useSelector } from '@xstate/react';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AndroidSymbol } from 'expo-symbols';
import { t } from 'i18next';

import { useSession } from './session-state';
import { elapsedSeconds } from '@/workout/session/session-view';
import { mss } from '@/lib/duration';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { dark as colors } from '@/theme';

// shortcut: no blur; Android can't blur the camera's SurfaceView. Revisit if the preview moves to a TextureView.
export const GLASS = 'border border-chalk/10 bg-surface/75';
const GLASS_FILL = 'rgba(24,25,20,0.75)';
export const CHIP_FILL = 'rgba(242,240,232,0.1)';

export function Frame({ landscape, children }: { landscape: boolean; children: ReactNode }) {
  const { top, bottom, left, right } = useSafeAreaInsets();
  return (
    <View
      className={`absolute inset-0 gap-3 ${landscape ? 'flex-row' : ''}`}
      style={{
        paddingTop: top + 12,
        paddingBottom: bottom + 12,
        paddingLeft: left + 12,
        paddingRight: right + 12,
      }}
    >
      {children}
    </View>
  );
}

export function CloseButton({ onPress, label }: { onPress: () => void; label: string }) {
  return <IconButton icon="close" label={label} size={20} fill={GLASS_FILL} onPress={onPress} />;
}

export function MuteButton({ muted, onPress }: { muted: boolean; onPress: () => void }) {
  return (
    <IconButton
      icon={muted ? 'volume_off' : 'volume_up'}
      label={t('workout:voiceCoach')}
      checked={!muted}
      size={20}
      fill={GLASS_FILL}
      onPress={onPress}
    />
  );
}

export function Chip({
  icon,
  label,
  checked,
  onPress,
}: {
  icon: AndroidSymbol;
  label: string;
  checked?: boolean;
  onPress: () => void;
}) {
  return (
    <IconButton
      icon={icon}
      label={label}
      checked={checked}
      size={18}
      color={checked === false ? colors.muted : colors.chalk}
      fill={CHIP_FILL}
      onPress={onPress}
    />
  );
}

export function Clock({
  recording,
  waiting,
  lowSpace = false,
}: {
  recording: boolean;
  waiting: boolean;
  lowSpace?: boolean;
}) {
  const elapsedS = useSelector(useSession(), elapsedSeconds);
  const time = mss(elapsedS);
  const text = recording
    ? t('workout:clock.rec', { time })
    : lowSpace
      ? t('workout:clock.lowStorage', { time })
      : waiting
        ? t('workout:clock.notRecording')
        : time;
  return (
    <View
      accessible
      accessibilityLabel={
        recording
          ? t('workout:clock.recording', { time })
          : lowSpace
            ? t('workout:clock.lowStorageLabel', { time })
            : text
      }
      className={`h-8 flex-row items-center gap-2 rounded-full px-3 ${GLASS}`}
    >
      {recording && <View className="size-2 rounded-full bg-warn" />}
      <Text
        className={`font-label text-sm tracking-widest ${recording || lowSpace || !waiting ? 'text-chalk' : 'text-muted'}`}
      >
        {text}
      </Text>
    </View>
  );
}

export function Caption({ text, muted }: { text: string; muted: boolean }) {
  return (
    <View
      accessibilityLiveRegion={muted ? 'polite' : 'none'}
      className={`h-10 max-w-full flex-row items-center gap-2 rounded-full px-4 ${GLASS}`}
    >
      <Icon name="volume_up" size={16} color={colors.muted} />
      <Text numberOfLines={1} className="shrink font-sans text-lg text-chalk">
        “{/[.!?]$/.test(text) ? text : `${text}.`}”
      </Text>
    </View>
  );
}

export function SecondaryButton({
  onPress,
  label,
  className = 'h-11',
}: {
  onPress: () => void;
  label: string;
  className?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`items-center justify-center rounded-full bg-chalk/10 px-3 ${className}`}
    >
      <Text numberOfLines={1} className="font-sans text-base font-medium text-chalk">
        {label}
      </Text>
    </Pressable>
  );
}

export function SetLine({ at, sets, label }: { at: number; sets: number; label: string }) {
  return (
    <View
      accessible
      accessibilityLabel={t('workout:set.line', { label, set: at + 1, sets })}
      className="gap-2"
    >
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        className="font-label text-xs font-medium tracking-widest text-muted"
      >
        {t('workout:set.lineShort', { label: label.toUpperCase(), set: at + 1, sets })}
      </Text>
      <View className="flex-row gap-1">
        {Array.from({ length: sets }, (_, i) => (
          <View
            key={i}
            className={`h-1.5 max-w-7 flex-1 rounded-full ${i < at ? 'bg-accent' : i === at ? 'bg-chalk' : 'bg-chalk/20'}`}
          />
        ))}
      </View>
    </View>
  );
}
