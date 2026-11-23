import { Link, useRouter, type Href } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, Text, View, type ScrollViewInstance, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ExerciseRow } from './exercise-row';
import { ActionChip, Chip, ChipDivider, ChipRow } from '@/components/chip';
import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';
import { FeedbackSheet } from '@/components/feedback-sheet';
import { GUTTER } from '@/components/screen';
import { haptic } from '@/components/haptics';
import { filterCatalog, type CatalogEntry, type Kind } from '@/challenges/catalog';

export function ChallengeCard({ entry, href }: { entry: CatalogEntry; href?: Href }) {
  const { t } = useTranslation('challenges');
  const single = entry.steps.length === 1 ? entry.steps[0] : null;
  const frequency =
    entry.days === 1
      ? t('catalogCard.inOneGo')
      : entry.schedule
        ? t('catalogCard.onTrainingDays')
        : t('catalogCard.aDay');
  const line = single
    ? t('catalogCard.line', {
        goal: single.goal.toUpperCase(),
        frequency: frequency.toUpperCase(),
      })
    : (entry.schedule ?? entry.note ?? t('catalogCard.steps', { count: entry.steps.length }));
  const what = single
    ? t('catalogCard.what', { name: single.name, goal: single.goal, frequency })
    : entry.steps.map((step) => step.name).join(', ');
  return (
    <Link href={href ?? { pathname: '/challenge/[id]', params: { id: entry.id } }} asChild>
      <ExerciseRow
        accessibilityRole="link"
        accessibilityLabel={t(entry.schedule ? 'catalogCard.labelSchedule' : 'catalogCard.label', {
          name: entry.name,
          what,
          count: entry.days,
          schedule: entry.schedule,
        })}
        name={entry.name}
        line={line}
        exercises={entry.steps.map((step) => step.exercise)}
        amount={entry.workload?.amount ?? entry.days}
        unit={entry.workload?.unit ?? t('catalog.unitDays', { count: entry.days })}
      />
    </Link>
  );
}

function SuggestExercise() {
  const colors = useColors();
  const { t } = useTranslation('challenges');
  const [open, setOpen] = useState(false);
  return (
    <>
      <View className="overflow-hidden rounded-2xl border border-dashed border-line">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('suggest.label')}
          android_ripple={{ color: colors.line }}
          onPress={() => setOpen(true)}
          className="flex-row items-center gap-4 py-4 pl-4 pr-5 ios:active:opacity-70"
        >
          <View className="size-11 items-center justify-center rounded-xl border border-line">
            <Icon name="chat_bubble" size={24} color={colors.muted} />
          </View>
          <View className="flex-1 gap-1">
            <Text className="font-sans text-lg tracking-tight text-chalk">
              {t('suggest.title')}
            </Text>
            <Text className="font-label text-xs tracking-wide text-muted">
              {t('suggest.tellUs')}
            </Text>
          </View>
        </Pressable>
      </View>
      <FeedbackSheet
        open={open}
        onClose={() => setOpen(false)}
        words={{
          kicker: t('suggest.kicker'),
          title: t('suggest.title'),
          lede: t('suggest.lede'),
          placeholder: t('suggest.placeholder'),
        }}
        note={t('suggest.note')}
        draft={(message) => ({ source: 'catalog', message })}
      />
    </>
  );
}

type Filter = ReturnType<typeof useCatalogFilter>;

export function useCatalogFilter(entries: readonly CatalogEntry[]) {
  const [kind, setKind] = useState<Kind>('all');
  const view = filterCatalog(entries, kind);
  if (view.shown !== kind) setKind(view.shown);
  const scroll = useRef<ScrollViewInstance>(null);
  const at = useRef({ chips: 0, list: 0 });
  return {
    view,
    scroll,
    onChipsHeight: (chips: number) => {
      at.current.chips = chips;
    },
    onListTop: (y: number) => {
      at.current.list = y;
    },
    pick: (next: Kind) => {
      if (next === kind) return;
      haptic('select');
      setKind(next);
      const start = at.current.list - at.current.chips - UNDER_CHIPS;
      if ((scroll.current?.scrollTop ?? 0) > start)
        scroll.current?.scrollTo({ y: start, animated: false });
    },
  };
}

const UNDER_CHIPS = 8;

export const FILTERS_STYLE = { marginHorizontal: -GUTTER, marginTop: -8 } as const;

export function CatalogFilters({ filter, style }: { filter: Filter; style?: ViewStyle }) {
  const colors = useColors();
  const router = useRouter();
  const { t } = useTranslation('challenges');
  return (
    <View style={style}>
      <View
        onLayout={(event) => filter.onChipsHeight(event.nativeEvent.layout.height)}
        style={{ paddingVertical: 8, backgroundColor: colors.ground }}
      >
        <ChipRow scroll inset={GUTTER}>
          <ActionChip
            label={t('filter.create')}
            icon="add"
            onPress={() => router.push('/create')}
          />
          <ChipDivider />
          {filter.view.chips.map(({ kind, count }) => (
            <Chip
              key={kind}
              label={t(`filter.${kind}`)}
              count={count}
              selected={filter.view.shown === kind}
              enabled={kind === 'all' || count > 0}
              onPress={() => filter.pick(kind)}
            />
          ))}
        </ChipRow>
      </View>
    </View>
  );
}

const HIDDEN = {
  position: 'absolute',
  left: 0,
  right: 0,
  opacity: 0,
  pointerEvents: 'none',
} as const;

function Shown({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <View
      collapsable={false}
      importantForAccessibility={on ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!on}
      style={on ? undefined : HIDDEN}
    >
      {children}
    </View>
  );
}

export function Catalog({ filter }: { filter: Filter }) {
  return (
    <View
      className="gap-2.5"
      style={{ marginTop: UNDER_CHIPS - 32 }}
      onLayout={(event) => filter.onListTop(event.nativeEvent.layout.y)}
    >
      {filter.view.order.map(({ entry, on }) => (
        <Shown key={entry.id} on={on}>
          <ChallengeCard entry={entry} />
        </Shown>
      ))}
      <Shown on={filter.view.shown === 'all'}>
        <SuggestExercise />
      </Shown>
    </View>
  );
}
