import type { AndroidSymbol } from 'expo-symbols';
import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useColors } from './colors';
import { Icon } from './icon';

export function SettingsGroup({
  label,
  footer,
  children,
}: {
  label?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const rows = Children.toArray(children);
  return (
    <View accessibilityLabel={label} className="gap-2">
      {label && (
        <Text
          accessibilityRole="header"
          className="pl-4 font-label text-xs tracking-widest text-muted"
        >
          {label}
        </Text>
      )}
      <View className="overflow-hidden rounded-[20px] bg-surface">
        {rows.map((row, index) => (
          <Fragment key={index}>
            {index > 0 && <View className="ml-16 h-px bg-line" />}
            {row}
          </Fragment>
        ))}
      </View>
      {typeof footer === 'string' ? (
        <Text className="px-4 font-sans text-[13px] leading-snug text-muted">{footer}</Text>
      ) : (
        footer
      )}
    </View>
  );
}

export function SettingsRow({
  icon,
  label,
  value,
  trail,
  onPress,
  control,
  warn = false,
  lit = false,
  disabled = false,
}: {
  icon: AndroidSymbol;
  label: string;
  value?: string;
  trail?: 'open' | 'away';
  onPress?: () => void;
  control?: ReactNode;
  warn?: boolean;
  lit?: boolean;
  disabled?: boolean;
}) {
  const colors = useColors();
  const tint = warn ? colors.warn : lit ? colors.ink : colors.chalk;
  const body = (
    <>
      <View
        className="size-8 items-center justify-center rounded-[10px]"
        style={{ backgroundColor: lit ? colors.accent : colors.line }}
      >
        <Icon name={icon} size={20} color={tint} filled={lit} />
      </View>
      <Text
        className="flex-1 font-sans text-base"
        style={{ color: warn ? colors.warn : colors.chalk }}
      >
        {label}
      </Text>
      {value !== undefined && (
        <Text numberOfLines={1} className="max-w-[45%] font-sans text-sm text-muted">
          {value}
        </Text>
      )}
      {trail && (
        <Icon
          name={trail === 'away' ? 'open_in_new' : 'chevron_right'}
          size={20}
          color={colors.muted}
        />
      )}
      {control}
    </>
  );
  const row = 'min-h-14 flex-row items-center gap-4 px-4 py-2';
  if (!onPress)
    return (
      <View className={row} style={{ opacity: disabled ? 0.5 : 1 }}>
        {body}
      </View>
    );
  return (
    <Pressable
      accessibilityRole={trail === 'away' ? 'link' : 'button'}
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      android_ripple={{ color: colors.line }}
      onPress={onPress}
      className={`${row} ios:active:opacity-70`}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      {body}
    </Pressable>
  );
}
