import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CatalogEntry } from '@/challenges/catalog';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { PrimaryButton } from '@/components/primary-button';
import { Sheet } from '@/components/sheet';
import { TextButton } from '@/components/text-button';

export type EntryViews = {
  stack: (entry: CatalogEntry) => ReactNode;
  steps: (entry: CatalogEntry) => ReactNode;
};

export const lengthWords = (entry: CatalogEntry) =>
  entry.schedule ?? (entry.days === 1 ? 'ONE DAY' : `${entry.days} DAYS · EVERY DAY`);

const styles = StyleSheet.create({
  row: {
    minHeight: 72,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, minWidth: 0, gap: 8, overflow: 'hidden' },
});

function PickRow({
  entry,
  views,
  onPick,
  onInfo,
}: {
  entry: CatalogEntry;
  views: EntryViews;
  onPick: () => void;
  onInfo: () => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.row, { borderColor: colors.line }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${entry.name}. ${lengthWords(entry).toLowerCase()}`}
        android_ripple={{ color: colors.line }}
        onPress={onPick}
        style={styles.body}
      >
        <View className="gap-1">
          <Text numberOfLines={1} className="font-sans text-lg text-chalk">
            {entry.name}
          </Text>
          <Text numberOfLines={1} className="font-label text-xs tracking-widest text-muted">
            {lengthWords(entry)}
          </Text>
        </View>
        {views.stack(entry)}
      </Pressable>
      <IconButton
        icon="info"
        label={`All exercises of ${entry.name}`}
        size={20}
        color={colors.muted}
        onPress={onInfo}
        edge
      />
    </View>
  );
}

function Group({
  title,
  entries,
  views,
  onPick,
  onInfo,
}: {
  title: string;
  entries: readonly CatalogEntry[];
  views: EntryViews;
  onPick: (id: string) => void;
  onInfo: (entry: CatalogEntry) => void;
}) {
  if (entries.length === 0) return null;
  return (
    <View>
      <Text
        accessibilityRole="header"
        className="pb-2 font-label text-xs tracking-widest text-muted"
      >
        {title}
      </Text>
      {entries.map((entry) => (
        <PickRow
          key={entry.id}
          entry={entry}
          views={views}
          onPick={() => onPick(entry.id)}
          onInfo={() => onInfo(entry)}
        />
      ))}
    </View>
  );
}

export function ChallengePicker({
  open,
  own,
  ready,
  views,
  onPick,
  onBuild,
  onDismiss,
}: {
  open: boolean;
  own: readonly CatalogEntry[];
  ready: readonly CatalogEntry[];
  views: EntryViews;
  onPick: (id: string) => void;
  onBuild: () => void;
  onDismiss: () => void;
}) {
  const colors = useColors();
  const [info, setInfo] = useState<CatalogEntry | null>(null);
  const close = () => {
    setInfo(null);
    onDismiss();
  };
  const pick = (id: string) => {
    setInfo(null);
    onPick(id);
  };
  return (
    <Sheet open={open} onDismiss={close}>
      {info ? (
        <>
          <TextButton
            label="All challenges"
            icon="arrow_back"
            onPress={() => setInfo(null)}
            start
          />
          {views.steps(info)}
          <PrimaryButton label="Stake this one" onPress={() => pick(info.id)} />
        </>
      ) : (
        <>
          <Text accessibilityRole="header" className="font-sans text-4xl font-light text-chalk">
            Pick a challenge
          </Text>
          <View className="overflow-hidden rounded-3xl bg-line">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Build a new one. Opens the challenge builder"
              android_ripple={{ color: colors.edge }}
              onPress={onBuild}
              className="flex-row items-center gap-4 p-4"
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
          </View>
          <Group title="YOURS" entries={own} views={views} onPick={pick} onInfo={setInfo} />
          <Group title="READY-MADE" entries={ready} views={views} onPick={pick} onInfo={setInfo} />
        </>
      )}
    </Sheet>
  );
}
