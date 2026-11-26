import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Share, Text, useWindowDimensions, View } from 'react-native';

import {
  finishedRow,
  hasStake,
  karmaStatus,
  listedRow,
  newSeason,
  nextTier,
  yours,
  seasonLine,
  tierName,
  totalKarma,
} from '@/arenas/arena-view';
import { useAccount } from '@/account/account-live';
import type { Listing, Overview } from '@/arenas/contract';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { KarmaScene, RestingScene } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { GUTTER, Screen } from '@/components/screen';
import { SwipeRow } from '@/components/swipe-row';
import { TextButton } from '@/components/text-button';
import { useNight } from '@/components/today';
import type { Day } from '@/lib/day';

import { ArenaCard } from './arena-card';
import { ArenaLimit } from './arena-limit';
import { ArenaRow } from './arena-row';
import { TierRosette } from './people';

const HOW = [
  'Pick a challenge and put karma on it. Keep it public so anyone can join, or share the link with friends.',
  'Everyone still in at the end splits the pot. If nobody drops, everyone keeps their stake.',
];

const mono = 'font-label text-xs tracking-widest text-muted';

function KarmaSplit({ free, staked }: { free: number; staked: number }) {
  const colors = useColors();
  return (
    <View
      accessible
      accessibilityLabel={`${free} free to stake, ${staked} staked`}
      className="gap-3 border-t border-line pt-4"
    >
      <View className="h-1 flex-row gap-0.5 overflow-hidden rounded-full">
        {free > 0 && <View style={{ flex: free, backgroundColor: colors.mark }} />}
        <View style={{ flex: staked, backgroundColor: colors.edge }} />
      </View>
      <View className="flex-row justify-between">
        <View className="gap-1">
          <Text className="font-sans text-2xl font-light tracking-tight text-chalk">{free}</Text>
          <Text className={mono}>FREE TO STAKE</Text>
        </View>
        <View className="items-end gap-1">
          <Text className="font-sans text-2xl font-light tracking-tight text-chalk">{staked}</Text>
          <Text className={mono}>STAKED</Text>
        </View>
      </View>
    </View>
  );
}

export function ArenasTab({
  overview,
  today,
  problem,
  refresh,
  seasonSeen,
  signIn,
  onSeeSeason,
  onNickname,
}: {
  overview: Overview;
  today: Day;
  problem: string | null;
  refresh?: { refreshing: boolean; onRefresh: () => void };
  seasonSeen: string | null;
  signIn: ReactNode;
  onSeeSeason: () => void;
  onNickname: () => void;
}) {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const night = useNight();
  const season = newSeason(overview, seasonSeen);
  const going = yours(overview.mine);
  const card = going.length > 1 ? width - 2 * GUTTER - 24 : width - 2 * GUTTER;
  const { paid } = useAccount();
  const [limited, setLimited] = useState(false);
  const startNew = () =>
    !paid && overview.organizing ? setLimited(true) : router.push('/arena/new');
  const finished = finishedRow(overview.finished);
  const karma = totalKarma(overview);
  const status = karmaStatus(overview, season !== null);
  return (
    <Screen
      label="ARENAS"
      action={<Text className={mono}>{seasonLine(today)}</Text>}
      refresh={refresh}
    >
      {problem && (
        <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
          <Icon name="cloud_off" size={18} color={colors.warn} />
          <Text className="flex-1 font-sans text-sm text-chalk">
            {problem} This may be out of date.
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
          accessibilityLabel={`${karma} karma, ${tierName(overview.tier)}. ${nextTier(karma).toLowerCase()}`}
          className="flex-row items-end gap-4"
        >
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            adjustsFontSizeToFit
            className="shrink font-sans text-9xl font-thin leading-numeral tracking-tighter text-chalk"
          >
            {karma}
          </Text>
          <View className="shrink-0 gap-1.5 pb-1">
            <TierRosette tier={overview.tier} size={24} />
            <Text className="font-label text-xs tracking-widest text-chalk">
              KARMA · {overview.tier.toUpperCase()}
            </Text>
            <Text className={mono}>{nextTier(karma)}</Text>
          </View>
        </View>
        {hasStake(overview) && <KarmaSplit free={overview.free} staked={overview.reserved} />}
        {status && (
          <Text className="font-sans text-lg font-light leading-snug text-chalk">{status}</Text>
        )}
        {!signIn && overview.nickname === null && (
          <ArenaRow
            icon="person"
            name="Pick a nickname"
            sub="PEOPLE IN YOUR ARENAS SEE IT"
            label="Pick a nickname. People in your arenas see it"
            onPress={onNickname}
          />
        )}
        {!signIn && overview.nickname !== null && (
          <View className="gap-2 border-t border-line pt-3">
            <View className="flex-row items-center gap-1">
              <View className="min-w-0 flex-1">
                <Text className={mono}>YOUR NICKNAME</Text>
                <Text numberOfLines={1} className="font-sans text-2xl font-light text-chalk">
                  {overview.nickname}
                </Text>
              </View>
              <IconButton
                icon="share"
                label="Share your nickname"
                edge
                onPress={() => void Share.share({ message: overview.nickname ?? '' })}
              />
            </View>
            <Text className="font-sans text-xs leading-normal text-muted">
              People in your arenas see this nickname. It can&apos;t be changed.
            </Text>
          </View>
        )}
      </View>

      <View className="gap-3">
        <View className="h-12 flex-row items-center justify-between">
          <Text accessibilityRole="header" className={mono}>
            {going.length > 1 ? `YOURS · ${going.length}` : 'YOURS'}
          </Text>
          {!signIn && <TextButton label="New arena" icon="add" onPress={startNew} edge />}
        </View>
        {going.length > 0 && (
          <SwipeRow itemWidth={card}>
            {going.map((one) => (
              <ArenaCard key={one.id} card={one} today={today} style={{ width: card }} />
            ))}
          </SwipeRow>
        )}
        {overview.mine.length === 0 && (
          <View className="gap-2">
            <Text className="font-sans text-2xl font-light tracking-tight text-chalk">
              No active arenas
            </Text>
            <Text className="font-sans text-base leading-normal text-soft">
              {overview.listed.length > 0
                ? 'Start a new one, or join a public one below.'
                : 'Start a new one, or open an arena link a friend sent you.'}
            </Text>
            {overview.listed.length === 0 && (
              <View className="items-center">
                <RestingScene width={(width - 2 * GUTTER) * 0.45} night={night} />
              </View>
            )}
            {signIn}
          </View>
        )}
      </View>

      <PublicRows listed={overview.listed} />
      {limited && <ArenaLimit onClose={() => setLimited(false)} />}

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

export function PublicRows({ listed }: { listed: readonly Listing[] }) {
  const router = useRouter();
  if (listed.length === 0) return null;
  return (
    <View>
      <Text accessibilityRole="header" className={`${mono} pb-2`}>
        PUBLIC ARENAS
      </Text>
      {listed.map((one) => {
        const row = listedRow(one);
        return (
          <ArenaRow
            key={one.code}
            icon="public"
            name={one.name}
            sub={row.sub}
            num={String(one.stake)}
            unit="STAKE"
            label={row.label}
            onPress={() =>
              router.push({ pathname: '/arena/join/[code]', params: { code: one.code } })
            }
          />
        );
      })}
    </View>
  );
}

export function ArenasWelcome({
  onStart,
  onLater,
}: {
  onStart: (() => void) | null;
  onLater: () => void;
}) {
  const { width } = useWindowDimensions();
  return (
    <Screen label="ARENAS">
      <View className="gap-6">
        <KarmaScene width={width - 2 * GUTTER} picture="duel" />
        <View className="gap-2">
          <Text accessibilityRole="header" className="font-sans text-4xl font-light text-chalk">
            Welcome to arenas
          </Text>
          <Text className="font-sans text-lg font-light leading-snug text-soft">
            A challenge you do together with other people, with karma on it.
          </Text>
        </View>
        <View className="border-t border-line">
          {HOW.map((text, i) => (
            <View key={text} className="flex-row gap-4 border-b border-line py-3.5">
              <Text className="w-4 pt-0.5 font-label text-xs text-muted">{i + 1}</Text>
              <Text className="flex-1 font-sans text-base leading-normal text-chalk">{text}</Text>
            </View>
          ))}
        </View>
        <View className="gap-3">
          {onStart && <PrimaryButton label="Start an arena" onPress={onStart} />}
          <View className="items-center">
            <TextButton label={onStart ? 'Look around first' : 'Look around'} onPress={onLater} />
          </View>
        </View>
      </View>
    </Screen>
  );
}
