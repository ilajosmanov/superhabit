import { useState, type ReactNode } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import type { CatalogEntry } from '@/challenges/catalog';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { GUTTER } from '@/components/screen';
import { Sheet } from '@/components/sheet';

export type EntryViews = {
  stack: (entry: CatalogEntry) => ReactNode;
  steps: (entry: CatalogEntry) => ReactNode;
};

export const lengthWords = (entry: CatalogEntry) =>
  entry.schedule ?? (entry.days === 1 ? 'ONE DAY' : `${entry.days} DAYS · EVERY DAY`);

const styles = StyleSheet.create({
  list: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: 16 },
  bleed: { marginHorizontal: -GUTTER, paddingHorizontal: GUTTER },
  body: {
    minHeight: 72,
    paddingVertical: 12,
    paddingRight: 44,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  info: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: -12,
    justifyContent: 'center',
  },
  infoButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});

function PickRow({
  entry,
  note,
  views,
  onPick,
  onInfo,
}: {
  entry: CatalogEntry;
  note: string | undefined;
  views: EntryViews;
  onPick: () => void;
  onInfo: () => void;
}) {
  const colors = useColors();
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${entry.name}. ${lengthWords(entry).toLowerCase()}${note ? `. ${note}` : ''}`}
        android_ripple={{ color: colors.line }}
        onPress={onPick}
        style={styles.bleed}
      >
        <View style={[styles.body, { borderColor: colors.line }]}>
          <View className="gap-1">
            <Text numberOfLines={1} className="font-sans text-lg text-chalk">
              {entry.name}
            </Text>
            <Text numberOfLines={1} className="font-label text-xs tracking-widest text-muted">
              {lengthWords(entry)}
            </Text>
            {note && <Text className="font-sans text-sm text-soft">{note}</Text>}
          </View>
          {views.stack(entry)}
        </View>
      </Pressable>
      <View style={styles.info}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`All exercises of ${entry.name}`}
          android_ripple={{ color: colors.line, borderless: true, radius: 24 }}
          onPress={onInfo}
          style={styles.infoButton}
        >
          <Icon name="info" size={20} color={colors.muted} />
        </Pressable>
      </View>
    </View>
  );
}

export function ChallengePicker({
  open,
  own,
  ready,
  noteOf,
  views,
  onPick,
  onBuild,
  onDismiss,
}: {
  open: boolean;
  own: readonly CatalogEntry[];
  ready: readonly CatalogEntry[];
  noteOf: (id: string) => string | undefined;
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
  const sections = [
    { title: 'YOURS', data: own },
    { title: 'READY-MADE', data: ready },
  ].filter(({ data }) => data.length > 0);
  return (
    <>
      <Sheet open={open} onDismiss={close} scroll={false}>
        <SectionList
          sections={sections}
          keyExtractor={(entry) => entry.id}
          stickySectionHeadersEnabled={false}
          initialNumToRender={6}
          maxToRenderPerBatch={4}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          style={styles.list}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View className="gap-6 pb-6">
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
            </View>
          }
          renderSectionHeader={({ section }) => (
            <Text
              accessibilityRole="header"
              className="pb-2 font-label text-xs tracking-widest text-muted"
            >
              {section.title}
            </Text>
          )}
          renderSectionFooter={() => <View className="h-6" />}
          renderItem={({ item }) => (
            <PickRow
              entry={item}
              note={noteOf(item.id)}
              views={views}
              onPick={() => pick(item.id)}
              onInfo={() => setInfo(item)}
            />
          )}
        />
      </Sheet>
      <Sheet
        open={open && info !== null}
        onDismiss={() => setInfo(null)}
        footer={info && <PrimaryButton label="Stake this one" onPress={() => pick(info.id)} />}
      >
        {info && views.steps(info)}
      </Sheet>
    </>
  );
}
