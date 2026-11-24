import { Pressable, Text, View } from 'react-native';

import type { CatalogEntry } from '@/challenges/catalog';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { Sheet } from '@/components/sheet';

import { ArenaRow } from './arena-row';

export const entryWords = (entry: CatalogEntry) =>
  [[...new Set(entry.steps.map((step) => step.name))].join(', ').toUpperCase(), entry.note]
    .filter(Boolean)
    .join(' · ');

export function ChallengePicker({
  open,
  own,
  onPick,
  onBuild,
  onDismiss,
}: {
  open: boolean;
  own: readonly CatalogEntry[];
  onPick: (id: string) => void;
  onBuild: () => void;
  onDismiss: () => void;
}) {
  const colors = useColors();
  return (
    <Sheet open={open} onDismiss={onDismiss}>
      <Text accessibilityRole="header" className="font-sans text-4xl font-light text-chalk">
        Pick a challenge
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Build a new one. Opens the challenge builder"
        android_ripple={{ color: colors.edge }}
        onPress={onBuild}
        className="flex-row items-center gap-4 overflow-hidden rounded-3xl bg-line p-4"
      >
        <View className="size-12 items-center justify-center rounded-xl bg-ground">
          <Icon name="add" size={24} />
        </View>
        <View className="flex-1 gap-1">
          <Text className="font-sans text-lg text-chalk">Build a new one</Text>
          <Text className="font-sans text-sm text-soft">Opens the challenge builder</Text>
        </View>
        <Icon name="chevron_right" size={20} color={colors.muted} />
      </Pressable>
      {own.length > 0 && (
        <View>
          <Text className="pb-2 font-label text-xs tracking-widest text-muted">YOURS</Text>
          {own.map((entry) => {
            const first = entry.steps[0]?.exercise;
            return (
              <ArenaRow
                key={entry.id}
                figure={first && <ExerciseFigure exercise={first} size={28} />}
                icon="flag"
                name={entry.name}
                sub={entryWords(entry)}
                label={`${entry.name}. ${entryWords(entry).toLowerCase()}`}
                onPress={() => onPick(entry.id)}
              />
            );
          })}
        </View>
      )}
    </Sheet>
  );
}
