import type { AndroidSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { GUTTER } from '@/components/screen';

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -GUTTER, paddingHorizontal: GUTTER },
  row: {
    minHeight: 72,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0, gap: 6, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  end: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  rule: {
    flexDirection: 'row',
    gap: 16,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

export function ArenaRow({
  icon,
  figure,
  name,
  sub,
  how,
  won = false,
  num,
  unit,
  dim = false,
  label,
  onPress,
}: {
  icon?: AndroidSymbol;
  figure?: ReactNode;
  name: string;
  sub: string;
  how?: string;
  won?: boolean;
  num?: string;
  unit?: string;
  dim?: boolean;
  label: string;
  onPress?: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      disabled={!onPress}
      android_ripple={onPress ? { color: colors.line } : undefined}
      onPress={onPress}
      style={styles.bleed}
    >
      <View style={[styles.row, { borderColor: colors.line }]}>
        <View style={[styles.tile, { borderColor: colors.line }]}>
          {figure ?? (icon && <Icon name={icon} size={22} color={colors.soft} />)}
        </View>
        <View style={styles.body}>
          <View style={styles.top}>
            <Text numberOfLines={1} className="flex-1 font-sans text-lg text-chalk">
              {name}
            </Text>
            {num !== undefined && (
              <View style={styles.end}>
                <Text
                  maxFontSizeMultiplier={1.2}
                  className="font-sans text-2xl font-light tracking-tight"
                  style={{ color: dim ? colors.muted : colors.chalk }}
                >
                  {num}
                </Text>
                {unit && (
                  <Text className="font-label text-xs tracking-widest text-muted">{unit}</Text>
                )}
              </View>
            )}
          </View>
          <Text numberOfLines={1} className="font-label text-xs tracking-widest text-muted">
            {sub}
          </Text>
          {how && (
            <Text
              numberOfLines={1}
              className="font-label text-xs tracking-widest"
              style={{ color: won ? colors.mark : colors.muted }}
            >
              {how}
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

export function Rules({ rules }: { rules: readonly { icon: AndroidSymbol; text: string }[] }) {
  const colors = useColors();
  return (
    <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line }}>
      {rules.map((rule) => (
        <View key={rule.text} style={[styles.rule, { borderColor: colors.line }]}>
          <Icon name={rule.icon} size={20} color={colors.muted} />
          <Text className="flex-1 font-sans text-base leading-normal text-chalk">{rule.text}</Text>
        </View>
      ))}
    </View>
  );
}
