import { Pressable, ScrollView, Text, View } from 'react-native';

import { type At, type Draft } from '@/challenges/builder';
import { ribbon, summary } from '@/challenges/builder-view';
import { useColors } from '@/components/colors';
import { ExerciseFigure } from '@/components/illustrations';
import { GUTTER } from '@/components/screen';

const label = 'font-label text-xs tracking-widest text-muted';

/**
 * Design 25b's ribbon: the day set by set, a bar each with its figure, a dot for a rest, a hairline where
 * the phone moves. A long day scrolls sideways. A tap opens that set's row: a shortcut for sight, as a
 * bar is narrower than a finger; TalkBack hears the day as one summary and edits on the part cards.
 */
export function BuilderRibbon({ draft, onOpen }: { draft: Draft; onOpen: (at: At) => void }) {
  const colors = useColors();
  const items = ribbon(draft);
  const { sets, moves } = summary(draft);
  const phone =
    moves === 0 ? 'PHONE STAYS' : moves === 1 ? 'PHONE MOVES ONCE' : `PHONE MOVES ${moves}×`;
  return (
    <View className="gap-2.5">
      <Text className={label}>THE DAY, SET BY SET</Text>
      {/* The wrapper reaches the screen edges and 8 past the bars: Android drops touches outside a
          parent's bounds, and a ScrollView clips. */}
      <View
        style={{ marginHorizontal: -GUTTER, marginVertical: -8 }}
        accessible
        accessibilityLabel={`The day: ${sets} ${sets === 1 ? 'set' : 'sets'}, ${phone.toLowerCase()}`}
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
                // Taller to touch; sideways the neighbours sit 2 apart, so no wider.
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
        <Text className={label}>
          {sets} {sets === 1 ? 'SET' : 'SETS'} · {phone}
        </Text>
        <Text className={label}>
          {draft.days} {draft.days === 1 ? 'DAY' : 'DAYS'}
        </Text>
      </View>
    </View>
  );
}
