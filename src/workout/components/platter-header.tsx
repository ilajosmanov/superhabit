import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import type { SessionLayout } from '@/workout/session/session-view';

import { Chip } from './controls';

export type PlatterProps = {
  view: SessionLayout;
  landscape: boolean;
  angle: SharedValue<number | null>;
  lowest: SharedValue<number | null>;
  onPause: () => void;
  onEndSet: () => void;
  onResume: () => void;
  onRestart: () => void;
  onEnd: () => void;
  onToggleVoice: () => void;
  onToggleSkeleton: () => void;
  onFlipCamera: () => void;
};

export const setLabel = ({ name, set, sets }: SessionLayout) =>
  `${name.toUpperCase()}${sets > 1 ? ` · ${set} OF ${sets}` : ''}`;

/** Label row with `children` chips; the mute chip lives here in landscape, in the top bar in portrait. */
export function Header({
  view,
  landscape,
  onToggleVoice,
  children,
}: PlatterProps & { children?: ReactNode }) {
  return (
    <View className={`flex-row items-center justify-between ${landscape ? 'h-9' : ''}`}>
      <Text
        numberOfLines={1}
        className="shrink font-label text-xs font-medium tracking-widest text-muted"
      >
        {setLabel(view)}
      </Text>
      <View className="flex-row gap-2">
        {children}
        {landscape && (
          <Chip
            icon={view.muted ? 'volume_off' : 'volume_up'}
            label="Voice coach"
            checked={!view.muted}
            onPress={onToggleVoice}
          />
        )}
      </View>
    </View>
  );
}
