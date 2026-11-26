import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { CallFailure } from '@/account/call';
import { refusalText } from '@/arenas/arena-view';
import {
  arenaPlan,
  lastDay,
  MAX_SIZE,
  MIN_SIZE,
  MIN_STAKE,
  startOpen,
  type Refusal,
} from '@/arenas/contract';
import {
  lengthNote,
  potLine,
  sizeFor,
  stakeCap,
  type Pickable,
  type rematch,
} from '@/arenas/new-arena';
import type { Draft } from '@/arenas/server';
import { AmountInput } from '@/components/amount-input';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { SwitchRow } from '@/components/switch-row';
import { TextButton } from '@/components/text-button';
import { addDays, dayLabel, type Day } from '@/lib/day';
import { storedPlan } from '@/workout/plan/plan';

import { ChallengePicker, lengthWords, type EntryViews } from './challenge-picker';
import { NicknameSheet } from './nickname-sheet';
import { StartDay } from './start-day';
import { failureText } from './unloaded';

const mono = 'font-label text-xs tracking-widest text-muted';

export function ArenaNew({
  today,
  free,
  own,
  ready,
  again = null,
  views,
  busy,
  readOnly,
  refused,
  failed,
  onPublish,
  onBuild,
  onPro,
  onClear,
}: {
  today: Day;
  free: number;
  own: readonly Pickable[];
  ready: readonly Pickable[];
  again?: ReturnType<typeof rematch> | null;
  views: EntryViews;
  busy: boolean;
  readOnly: boolean;
  refused: Refusal | null;
  failed: CallFailure | null;
  onPublish: (arena: Draft) => void;
  onBuild: () => void;
  onPro: () => void;
  onClear: () => void;
}) {
  const colors = useColors();
  const [pickedId, setPicked] = useState(again?.pick?.entry.id ?? null);
  const [picking, setPicking] = useState(false);
  const [endless, setEndless] = useState(again?.endless ?? false);
  const [listed, setListed] = useState(again?.public ?? true);
  const [start, setStart] = useState(addDays(today, 1));
  const [chosenStake, setStake] = useState(again?.stake ?? MIN_STAKE);
  const [size, setSize] = useState(sizeFor(again?.size ?? 8));
  const mine = again?.pick ? [again.pick, ...own] : own;
  const picked = [...mine, ...ready].find(({ entry }) => entry.id === pickedId) ?? null;
  const cap = stakeCap(free);
  const stake = Math.max(MIN_STAKE, Math.min(chosenStake, cap));
  const pot = potLine(stake, size);
  const challenge = picked?.challenge;
  const arena = challenge && {
    name: challenge.name,
    plan: storedPlan(challenge),
    days: challenge.days,
    dailyTotal: challenge.dailyTotal,
    endless,
    public: listed,
    startsOn: start,
    stake,
    size,
  };
  const end = arena && lastDay(arena);
  const invalid = !startOpen(today, start)
    ? 'That start day can no longer be picked. Pick another.'
    : arena && !arenaPlan(arena)
      ? `${arena.name} can't be staked as it is. Pick another challenge.`
      : null;
  const problem = failed
    ? failureText(failed)
    : refused && refused.problem !== 'limit' && refused.problem !== 'nickname'
      ? refusalText(refused)
      : invalid;

  return (
    <Screen
      title="New arena"
      intro="A challenge several people do together, with karma on it."
      footer={
        <View className="gap-3">
          {problem && (
            <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-warn">
              {problem}
            </Text>
          )}
          <PrimaryButton
            label={busy ? 'Publishing…' : `Publish · put in ${stake}`}
            disabled={
              !arena ||
              busy ||
              readOnly ||
              stake > free ||
              invalid !== null ||
              refused?.problem === 'limit'
            }
            onPress={() => arena && onPublish(arena)}
          />
        </View>
      }
    >
      <View className="gap-3">
        <View className="h-6 flex-row items-center justify-between">
          <Text className={mono}>CHALLENGE</Text>
          {picked && (
            <TextButton label="Change" color={colors.mark} onPress={() => setPicking(true)} edge />
          )}
        </View>
        {picked ? (
          <View className="gap-4 rounded-3xl border border-line bg-surface p-5">
            <Text className="font-sans text-3xl font-light tracking-tight text-chalk">
              {picked.entry.name}
            </Text>
            <View className="gap-3 border-t border-line pt-4">
              {views.stack(picked.entry)}
              <Text className={mono}>{lengthWords(picked.entry)}</Text>
            </View>
          </View>
        ) : (
          <View className="overflow-hidden rounded-3xl border border-dashed border-edge">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pick a challenge. Yours or a ready-made one"
              android_ripple={{ color: colors.line }}
              onPress={() => setPicking(true)}
              className="flex-row items-center gap-4 p-5 ios:active:opacity-70"
            >
              <View className="size-12 items-center justify-center rounded-xl bg-line">
                <Icon name="add" size={24} color={colors.soft} />
              </View>
              <View className="flex-1 gap-1">
                <Text className="font-sans text-lg text-chalk">Pick a challenge</Text>
                <Text className="font-sans text-sm text-muted">Yours or a ready-made one</Text>
              </View>
            </Pressable>
          </View>
        )}
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>
            {endless ? '∞ DAYS' : challenge ? `${challenge.days} DAYS` : 'DAYS'}
          </Text>
          {end && (
            <Text className={mono}>{`${endless ? 'ENDS BY' : 'ENDS'} ${dayLabel(end)}`}</Text>
          )}
        </View>
        <SwitchRow
          label="∞ Until one is left"
          note={lengthNote(challenge?.days ?? null)}
          value={endless}
          onChange={setEndless}
        />
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>STARTS</Text>
          <Text className={mono}>{dayLabel(start)}</Text>
        </View>
        <StartDay today={today} start={start} onPick={setStart} />
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>EVERYONE PUTS IN</Text>
          <Text className={mono}>YOU HAVE {free}</Text>
        </View>
        {cap > MIN_STAKE ? (
          <AmountInput
            value={stake}
            range={{ min: MIN_STAKE, max: cap, step: 5 }}
            limit={cap}
            labels={['KARMA']}
            name="Karma everyone puts in"
            onChange={(amount) => setStake(amount === 'max' ? cap : amount)}
          />
        ) : (
          <Text className="font-sans text-base text-soft">
            {cap === MIN_STAKE
              ? `Everyone puts in ${MIN_STAKE}, all your free karma allows.`
              : `You have ${free} free karma. An arena needs at least ${MIN_STAKE}.`}
          </Text>
        )}
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>PEOPLE, AT MOST</Text>
          <Text className={mono}>{pot.sub}</Text>
        </View>
        <AmountInput
          value={size}
          range={{ min: MIN_SIZE, max: MAX_SIZE, step: 1 }}
          limit={MAX_SIZE}
          labels={['PEOPLE']}
          name="People, at most"
          onChange={(amount) => setSize(sizeFor(amount === 'max' ? MAX_SIZE : amount))}
        />
        <Text className="font-sans text-sm text-muted">{pot.line}</Text>
      </View>

      <SwitchRow
        label="Private"
        note={
          listed
            ? 'Off: listed under Public arenas for everyone to join.'
            : 'On: only people with the link can find it and join.'
        }
        value={!listed}
        onChange={(on) => setListed(!on)}
      />

      {refused?.problem === 'limit' && (
        <View className="gap-2 rounded-2xl bg-surface p-4">
          <View className="flex-row items-start gap-3">
            <Icon name="info" size={20} color={colors.muted} />
            <Text className="flex-1 font-sans text-sm leading-normal text-soft">
              On the free plan you run one arena of your own at a time. Joining others is always
              free.
            </Text>
          </View>
          <TextButton label="See Pro" icon="all_inclusive" onPress={onPro} start />
        </View>
      )}

      <ChallengePicker
        open={picking}
        own={mine.map(({ entry }) => entry)}
        ready={ready.map(({ entry }) => entry)}
        views={views}
        onPick={(id) => {
          setPicked(id);
          setPicking(false);
        }}
        onBuild={() => {
          setPicking(false);
          onBuild();
        }}
        onDismiss={() => setPicking(false)}
      />
      <NicknameSheet
        open={refused?.problem === 'nickname'}
        onDismiss={onClear}
        onDone={() => arena && onPublish(arena)}
      />
    </Screen>
  );
}
