import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import type { CallFailure } from '@/account/call';
import { refusalText } from '@/arenas/arena-view';
import {
  arenaPlan,
  lastDay,
  lastStart,
  MAX_SIZE,
  MIN_SIZE,
  MIN_STAKE,
  startOpen,
  type Refusal,
} from '@/arenas/contract';
import {
  AUDIENCES,
  audienceNote,
  ENDINGS,
  endingNote,
  potLine,
  sizeFor,
  stakeCap,
  type Pickable,
  type rematch,
} from '@/arenas/new-arena';
import type { Draft } from '@/arenas/server';
import { fromChallenge, type Draft as Rests } from '@/challenges/builder';
import { AmountInput } from '@/components/amount-input';
import { useColors } from '@/components/colors';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { Segments } from '@/components/segments';
import { TextButton } from '@/components/text-button';
import { addDays, type Day } from '@/lib/day';
import { storedPlan, type Challenge } from '@/workout/plan/plan';
import { withRests } from '@/workout/plan/schedule';

import { ChallengePicker, lengthWords, type EntryViews } from './challenge-picker';
import { NicknameSheet } from './nickname-sheet';
import { failureText } from './unloaded';

const mono = 'font-label text-xs tracking-widest text-muted';

type When = {
  today: Day;
  last: Day;
  draft: Rests;
  start: Day;
  endsBy?: Day;
  onChange: (draft: Rests, start: Day) => void;
};

export function ArenaNew({
  today,
  built,
  free,
  own,
  ready,
  again = null,
  views,
  when,
  takeover,
  busy,
  readOnly,
  refused,
  failed,
  onPublish,
  onBuild,
  onClear,
}: {
  today: Day;
  built: string | null;
  free: number;
  own: readonly Pickable[];
  ready: readonly Pickable[];
  again?: ReturnType<typeof rematch> | null;
  views: EntryViews;
  when: (block: When) => ReactNode;
  takeover: (pickId: string, playing: Challenge, start: Day) => string | null;
  busy: boolean;
  readOnly: boolean;
  refused: Refusal | null;
  failed: CallFailure | null;
  onPublish: (arena: Draft, schedule: Challenge['schedule']) => void;
  onBuild: () => void;
  onClear: () => void;
}) {
  const colors = useColors();
  const [pickedId, setPicked] = useState(built ?? again?.pick?.entry.id ?? null);
  const [seenBuilt, setSeenBuilt] = useState(built);
  if (built !== seenBuilt) {
    setSeenBuilt(built);
    if (built) setPicked(built);
  }
  const [picking, setPicking] = useState(false);
  const [endless, setEndless] = useState(again?.endless ?? false);
  const [listed, setListed] = useState(again?.public ?? true);
  const [start, setStart] = useState(addDays(today, 1));
  const [rested, setRested] = useState<{ id: string; draft: Rests } | null>(null);
  const [chosenStake, setStake] = useState(again?.stake ?? MIN_STAKE);
  const [size, setSize] = useState(sizeFor(again?.size ?? 8));
  const mine = again?.pick ? [again.pick, ...own] : own;
  const picked = [...mine, ...ready].find(({ entry }) => entry.id === pickedId) ?? null;
  const cap = stakeCap(free);
  const stake = Math.max(MIN_STAKE, Math.min(chosenStake, cap));
  const pot = potLine(stake, size);
  const draft =
    picked && (rested?.id === picked.entry.id ? rested.draft : fromChallenge(picked.challenge));
  const challenge = picked && draft && withRests(picked.challenge, draft.schedule);
  const arena = picked &&
    challenge && {
      challengeId: picked.entry.id,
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
  const line = picked && challenge && takeover(picked.entry.id, challenge, start);
  const publish = () => arena && challenge && onPublish(arena, challenge.schedule);
  const invalid = !startOpen(today, start)
    ? 'That start day can no longer be picked. Pick another.'
    : arena && !arenaPlan(arena)
      ? `${arena.name} can't be staked as it is. Pick another challenge.`
      : null;
  const problem = failed
    ? failureText(failed)
    : refused && refused.problem !== 'nickname'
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
            disabled={!arena || busy || readOnly || stake > free || invalid !== null}
            onPress={publish}
          />
        </View>
      }
    >
      <View className="gap-3">
        <View className="h-6 flex-row items-center justify-between">
          <Text className={mono}>CHALLENGE</Text>
          <TextButton
            label={picked ? 'Change' : 'Pick'}
            color={colors.mark}
            onPress={() => setPicking(true)}
            edge
          />
        </View>
        {picked && (
          <View className="gap-4 rounded-3xl border border-line bg-surface p-5">
            <Text className="font-sans text-3xl font-light tracking-tight text-chalk">
              {picked.entry.name}
            </Text>
            <View className="gap-3 border-t border-line pt-4">
              {views.stack(picked.entry)}
              <Text className={mono}>{lengthWords(picked.entry)}</Text>
            </View>
          </View>
        )}
      </View>

      {picked && draft && (
        <View className="gap-3">
          <Text className={mono}>STARTS</Text>
          {when({
            today,
            last: lastStart(today),
            draft,
            start,
            endsBy: endless && end ? end : undefined,
            onChange: (next, to) => {
              setRested({ id: picked.entry.id, draft: next });
              setStart(to);
            },
          })}
          {line && <Text className="font-sans text-sm text-soft">{line}</Text>}
        </View>
      )}

      <View className="gap-3">
        <Text className={mono}>HOW IT ENDS</Text>
        <Segments
          choices={ENDINGS}
          value={ENDINGS[endless ? 1 : 0]}
          onChange={(choice) => setEndless(choice === 'Last one standing')}
        />
        <Text className="font-sans text-sm text-muted">
          {endingNote(endless, challenge && end ? { days: challenge.days, on: end } : null)}
        </Text>
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>EVERYONE PUTS IN</Text>
          <Text className={mono}>{free} FREE</Text>
        </View>
        {cap > MIN_STAKE ? (
          <AmountInput
            value={stake}
            range={{ min: MIN_STAKE, max: cap, step: 1 }}
            limit={cap}
            labels={['KARMA']}
            name="Karma everyone puts in"
            onChange={(amount) => setStake(amount === 'max' ? cap : amount)}
          />
        ) : (
          <Text className="font-sans text-base text-soft">
            {cap === MIN_STAKE
              ? `You have ${free} free karma, so everyone puts in ${MIN_STAKE}. With more free, you can raise it.`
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

      <View className="gap-3">
        <Text className={mono}>WHO CAN JOIN</Text>
        <Segments
          choices={AUDIENCES}
          value={AUDIENCES[listed ? 0 : 1]}
          onChange={(choice) => setListed(choice === 'Anyone')}
        />
        <Text className="font-sans text-sm text-muted">{audienceNote(listed)}</Text>
      </View>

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
      <NicknameSheet open={refused?.problem === 'nickname'} onDismiss={onClear} onDone={publish} />
    </Screen>
  );
}
