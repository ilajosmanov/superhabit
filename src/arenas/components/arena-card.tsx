import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { cardView } from '@/arenas/arena-view';
import type { Card } from '@/arenas/contract';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import type { Day } from '@/lib/day';

const styles = StyleSheet.create({
  cell: {
    width: 12,
    height: 12,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    borderRadius: 4,
    borderWidth: 1,
  },
  face: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  behind: { marginLeft: -8 },
});

export function ArenaCard({ card, today, style }: { card: Card; today: Day; style?: ViewStyle }) {
  const colors = useColors();
  const view = cardView(card, today);
  const faces = view.more > 0 ? [...view.faces, `+${view.more}`] : view.faces;
  return (
    <View
      className="overflow-hidden rounded-3xl border border-line"
      style={[
        {
          backgroundImage: `radial-gradient(ellipse at 85% 15%, ${colors.surface} 0%, ${colors.ground} 70%)`,
        },
        style,
      ]}
    >
      <Link href={{ pathname: '/arena/[id]', params: { id: card.id } }} asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={view.label}
          android_ripple={{ color: colors.line }}
          className="gap-5 p-5 ios:active:opacity-70"
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              {view.done && <Icon name="check" size={16} />}
              {view.due && <View className="size-1.5 rounded-full bg-accent" />}
              <Text className="font-label text-xs tracking-widest text-muted">{view.status}</Text>
            </View>
            <Icon name="arrow_forward" size={20} />
          </View>

          <View className="flex-row items-end justify-between gap-3">
            <View className="shrink gap-2.5">
              <Text className="font-label text-xs tracking-widest text-muted">{view.kind}</Text>
              <Text className="font-sans text-3xl font-light leading-none tracking-tight text-chalk">
                {card.name}
              </Text>
              <View className="min-h-3 w-44 flex-row flex-wrap gap-1.5">
                {view.cells.map((cell, i) => (
                  <View
                    key={i}
                    style={[styles.cell, { borderColor: cell.on ? colors.accent : colors.line }]}
                  >
                    {cell.fill > 0 && (
                      <View style={{ height: '100%', backgroundColor: colors.accent }} />
                    )}
                  </View>
                ))}
              </View>
            </View>
            <View className="items-end gap-1">
              <Text
                maxFontSizeMultiplier={1}
                className="font-sans text-8xl font-extralight leading-numeral tracking-tighter text-chalk"
              >
                {view.day}
              </Text>
              <Text className="font-label text-xs tracking-widest text-muted">{view.of}</Text>
            </View>
          </View>

          <View className="flex-row items-center justify-between gap-2 border-t border-line pt-4">
            <View className="shrink flex-row items-center gap-2">
              <View className="flex-row">
                {faces.map((face, i) => (
                  <View
                    key={`${i}${face}`}
                    style={[
                      styles.face,
                      i > 0 && styles.behind,
                      { borderColor: colors.surface, backgroundColor: colors.line },
                    ]}
                  >
                    <Text className="font-sans text-[11px] text-soft">{face}</Text>
                  </View>
                ))}
              </View>
              <Text
                numberOfLines={1}
                className="shrink font-label text-[11px] tracking-wider text-muted"
              >
                {view.left}
              </Text>
            </View>
            <View className="flex-row items-baseline gap-1.5">
              <Text className="font-sans text-[28px] font-extralight tracking-tighter text-chalk">
                {card.pot}
              </Text>
              <Text className="font-label text-[11px] tracking-widest text-muted">POT</Text>
            </View>
          </View>
        </Pressable>
      </Link>
    </View>
  );
}
