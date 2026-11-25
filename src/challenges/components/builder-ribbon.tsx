import { Pressable, ScrollView, Text, View } from 'react-native';
import { t } from 'i18next';

import { type At, type Draft } from '@/challenges/builder';
import { ribbon, summary } from '@/challenges/builder-view';
import { useColors } from '@/components/colors';
import { ExerciseFigure } from '@/components/illustrations';
import { GUTTER } from '@/components/screen';

const label = 'font-label text-xs tracking-widest text-muted';

export function BuilderRibbon({ draft, onOpen }: { draft: Draft; onOpen: (at: At) => void }) {
  const colors = useColors();
  const items = ribbon(draft);
  const { sets, moves } = summary(draft);
  const way = moves === 0 ? 'stays' : moves === 1 ? 'movesOnce' : 'moves';
  const phone = t(`challenges:ribbon.${way}`, { count: moves });
  const spoken = t(`challenges:ribbon.spoken.${way}`, { count: moves });
  return (
    <View className="gap-2.5">
      <Text className={label}>{t('challenges:ribbon.title')}</Text>
      <View
        style={{ marginHorizontal: -GUTTER, marginVertical: -8 }}
        accessible
        accessibilityLabel={t('challenges:ribbon.label', { count: sets, phone: spoken })}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: GUTTER,
            paddingVertical: 8,
            gap: 2,
            alignItems: 'flex-start',
          }}
        >
          {items.map((item, i) => {
            if (item.kind === 'rest') {
              return (
                <View key={i} className="h-8 w-2 items-center justify-end">
                  <View className="size-[3px] rounded-full bg-faint" />
                </View>
              );
            }
            if (item.kind === 'move') {
              return (
                <View key={i} className="h-14 items-center" style={{ width: 17 }}>
                  <View className="h-14 w-px bg-edge" />
                </View>
              );
            }
            return (
              <Pressable
                key={i}
                onPress={() => onOpen(item.at)}
                hitSlop={{ top: 8, bottom: 8 }}
                className="w-[22px] items-center gap-1.5"
              >
                <View className="h-8 w-full rounded-sm" style={{ backgroundColor: colors.soft }} />
                <ExerciseFigure exercise={item.exercise} size={18} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <View className="flex-row justify-between">
        <Text className={label}>{t('challenges:ribbon.sets', { count: sets, phone })}</Text>
        <Text className={label}>{t('challenges:ribbon.days', { count: draft.days })}</Text>
      </View>
    </View>
  );
}
