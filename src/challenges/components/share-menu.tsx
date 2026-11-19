import type { AndroidSymbol } from 'expo-symbols';
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { Sheet, type SheetHandle } from '@/components/sheet';
import type { ShareRow, ShareTarget } from '@/challenges/share-targets';

const ICONS: Record<ShareTarget, AndroidSymbol> = {
  story: 'amp_stories',
  reel: 'movie',
  more: 'share',
};

export function ShareMenu({
  label,
  rows,
  fill,
  disabled,
  onOpenChange,
  onPick,
}: {
  label: string;
  rows: readonly ShareRow[];
  fill: string;
  disabled: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (target: ShareTarget) => void;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const sheet = useRef<SheetHandle>(null);
  const toggle = (now: boolean) => {
    setOpen(now);
    onOpenChange(now);
  };
  const pick = (target: ShareTarget) =>
    void (sheet.current?.hide() ?? Promise.resolve()).then(() => {
      toggle(false);
      onPick(target);
    });
  return (
    <>
      <IconButton
        icon="share"
        label={label}
        fill={fill}
        disabled={disabled}
        onPress={() => (rows.length === 1 ? onPick(rows[0].target) : toggle(true))}
      />
      <Sheet ref={sheet} open={open} onDismiss={() => toggle(false)}>
        <Text className="font-label text-xs tracking-widest text-soft">{label.toUpperCase()}</Text>
        <View className="-mx-6">
          {rows.map(({ target, title, note, enabled }) => (
            <Pressable
              key={target}
              accessibilityRole="button"
              accessibilityLabel={note ? `${title}, ${note}` : title}
              accessibilityState={{ disabled: !enabled }}
              disabled={!enabled}
              onPress={() => pick(target)}
              android_ripple={{ color: colors.line }}
              className="min-h-14 flex-row items-center gap-4 px-6 py-3"
              style={{ opacity: enabled ? 1 : 0.4 }}
            >
              <Icon name={ICONS[target]} size={24} color={colors.chalk} />
              <Text className="flex-1 font-sans text-lg text-chalk">{title}</Text>
              {note && (
                <Text className="font-label text-xs tracking-widest text-muted">
                  {note.toUpperCase()}
                </Text>
              )}
            </Pressable>
          ))}
        </View>
      </Sheet>
    </>
  );
}
