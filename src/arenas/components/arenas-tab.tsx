import { useRouter } from 'expo-router';
import { Text, useWindowDimensions, View } from 'react-native';

import { FAILURE_TEXT, type CallFailure } from '@/account/call';
import {
  comingUp,
  comingUpRow,
  finishedRow,
  karmaStatus,
  newSeason,
  nextTier,
  running,
  seasonLine,
  tierName,
} from '@/arenas/arena-view';
import type { Overview } from '@/arenas/contract';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { KarmaScene } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { GUTTER, Screen } from '@/components/screen';
import { SwipeRow } from '@/components/swipe-row';
import { TextButton } from '@/components/text-button';
import type { Day } from '@/lib/day';

import { ArenaCard } from './arena-card';
import { ArenaRow } from './arena-row';
import { TierRosette } from './people';

const HOW = [
  'Pick a challenge and put karma on it. Others join with the same stake.',
  'Do every day of it. Miss one and you are out: your stake goes to the pot.',
  'Everyone still in at the end splits the pot. If nobody drops, everyone keeps their stake.',
];

const mono = 'font-label text-xs tracking-widest text-muted';

export function ArenasTab({
  overview,
  today,
  problem,
  refresh,
  seasonSeen,
  onSeeSeason,
}: {
  overview: Overview;
  today: Day;
  problem: CallFailure | null;
  refresh?: { refreshing: boolean; onRefresh: () => void };
  seasonSeen: string | null;
  onSeeSeason: () => void;
}) {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const season = newSeason(overview, seasonSeen);
  const going = running(overview.mine);
  const waiting = comingUp(overview.mine);
  const empty = overview.mine.length === 0 && overview.finished.count === 0;
  const card = going.length > 1 ? width - 2 * GUTTER - 24 : width - 2 * GUTTER;
  const startNew = () => router.push('/arena/new');
  const finished = finishedRow(overview.finished);
  return (
    <Screen
      label="ARENAS"
      action={<Text className={mono}>{seasonLine(overview.season, today)}</Text>}
      refresh={refresh}
    >
      {problem && (
        <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
          <Icon name="cloud_off" size={18} color={colors.warn} />
          <Text className="flex-1 font-sans text-sm text-chalk">
            {FAILURE_TEXT[problem]} This may be out of date.
          </Text>
        </View>
      )}

      {season && (
        <View className="-mb-2 flex-row items-start gap-3.5 rounded-[20px] bg-surface p-4">
          <TierRosette tier={overview.tier} size={26} />
          <View className="flex-1 gap-1.5">
            <Text className="font-sans text-base text-chalk">{season.title}</Text>
            <Text className="font-sans text-sm leading-normal text-muted">{season.text}</Text>
          </View>
          <IconButton
            icon="close"
            label="Dismiss"
            size={20}
            color={colors.muted}
            onPress={onSeeSeason}
            style={{ margin: -12 }}
          />
        </View>
      )}

      <View className="gap-4">
        <View
          accessible
          accessibilityLabel={`${overview.karma} karma, ${tierName(overview.tier)}. ${nextTier(overview.karma).toLowerCase()}`}
          className="flex-row items-end gap-4"
        >
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            adjustsFontSizeToFit
            className="shrink font-sans text-9xl font-thin leading-numeral tracking-tighter text-chalk"
          >
            {overview.karma}
          </Text>
          <View className="shrink-0 gap-1.5 pb-1">
            <TierRosette tier={overview.tier} size={24} />
            <Text className="font-label text-xs tracking-widest text-chalk">
              KARMA · {overview.tier.toUpperCase()}
            </Text>
            <Text className={mono}>{nextTier(overview.karma)}</Text>
          </View>
        </View>
        <Text className="font-sans text-lg font-light leading-snug text-chalk">
          {karmaStatus(overview, season !== null)}
        </Text>
      </View>

      {empty ? (
        <View className="gap-6">
          <KarmaScene width={width - 2 * GUTTER} picture="duel" />
          <View className="border-t border-line">
            {HOW.map((text, i) => (
              <View key={text} className="flex-row gap-4 border-b border-line py-3.5">
                <Text className="w-4 pt-0.5 font-label text-xs text-muted">{i + 1}</Text>
                <Text className="flex-1 font-sans text-base leading-normal text-chalk">{text}</Text>
              </View>
            ))}
          </View>
          <PrimaryButton label="Start an arena" onPress={startNew} />
        </View>
      ) : (
        <View className="gap-3">
          <View className="h-12 flex-row items-center justify-between">
            <Text accessibilityRole="header" className={mono}>
              {going.length > 1 ? `YOURS · ${going.length} RUNNING` : 'YOURS'}
            </Text>
            <TextButton label="New arena" icon="add" onPress={startNew} edge />
          </View>
          {going.length > 0 && (
            <SwipeRow itemWidth={card}>
              {going.map((one) => (
                <ArenaCard key={one.id} card={one} style={{ width: card }} />
              ))}
            </SwipeRow>
          )}
        </View>
      )}

      {waiting.length > 0 && (
        <View>
          <Text accessibilityRole="header" className={`${mono} pb-2`}>
            COMING UP
          </Text>
          {waiting.map((one) => {
            const row = comingUpRow(one);
            return (
              <ArenaRow
                key={one.id}
                icon="hourglass_top"
                name={one.name}
                sub={row.sub}
                num={String(one.stake)}
                unit="STAKE"
                label={row.label}
                onPress={() => router.push({ pathname: '/arena/[id]', params: { id: one.id } })}
              />
            );
          })}
        </View>
      )}

      {overview.finished.count > 0 && (
        <ArenaRow
          icon="history"
          name="Finished arenas"
          sub={finished.sub}
          num={finished.num}
          unit="KARMA"
          label={finished.label}
          onPress={() => router.push('/arena/history')}
        />
      )}
    </Screen>
  );
}
