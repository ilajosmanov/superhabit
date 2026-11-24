import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { FAILURE_TEXT, type CallFailure } from '@/account/call';
import {
  arenaSummary,
  endsOn,
  lengthNote,
  potLine,
  stakeFor,
  type Pickable,
  type rematch,
} from '@/arenas/arena-view';
import { MAX_SIZE, MAX_STAKE, MIN_STAKE, type NewArena, type Refusal } from '@/arenas/contract';
import { AmountInput } from '@/components/amount-input';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { Segments } from '@/components/segments';
import { TextButton } from '@/components/text-button';
import { addDays, dayLabel, type Day } from '@/lib/day';

import { ChallengePicker, entryWords } from './challenge-picker';
import { NicknameSheet } from './nickname-sheet';
import { StartCalendar } from './start-calendar';

const LENGTHS = [1, 7, 14, 21, 30, 0] as const;
const mono = 'font-label text-xs tracking-widest text-muted';

const REFUSED: Partial<Record<Refusal, string>> = {
  karma: "You don't have that much free karma. Pick a smaller stake.",
  busy: 'Something changed while you published. Try again.',
};

export function ArenaNew({
  today,
  free,
  own,
  again = null,
  busy,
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
  again?: ReturnType<typeof rematch> | null;
  busy: boolean;
  refused: Refusal | null;
  failed: CallFailure | null;
  onPublish: (arena: NewArena) => void;
  onBuild: () => void;
  onPro: () => void;
  onClear: () => void;
}) {
  const colors = useColors();
  const [pickedId, setPicked] = useState(again?.pick?.entry.id ?? null);
  const [picking, setPicking] = useState(false);
  const [length, setLength] = useState(
    LENGTHS.find((one) => again && one === (again.days ?? 0)) ?? 14,
  );
  const [start, setStart] = useState(addDays(today, 1));
  const [stake, setStake] = useState(again?.stake ?? stakeFor(free));
  const [size, setSize] = useState(Math.min(MAX_SIZE, again?.size ?? 8));
  const choices = again?.pick ? [again.pick, ...own] : own;
  const picked = choices.find(({ entry }) => entry.id === pickedId) ?? null;
  const days = length === 0 ? null : length;
  const end = endsOn({ startsOn: start, days });
  const pot = potLine(stake, size);
  const arena: NewArena | null = picked && {
    name: picked.entry.name,
    plan: picked.plan,
    dailyTotal: false,
    days,
    startsOn: start,
    stake,
    size,
  };
  const invalid =
    stake < MIN_STAKE
      ? `Everyone puts in at least ${MIN_STAKE} karma.`
      : stake > free
        ? free < MIN_STAKE
          ? `You have ${free} free karma. An arena needs at least ${MIN_STAKE}.`
          : `You have ${free} free karma. Put in ${free} or less.`
        : size < 2
          ? 'An arena needs at least 2 people.'
          : null;
  const problem = failed ? FAILURE_TEXT[failed] : refused ? REFUSED[refused] : invalid;

  return (
    <Screen
      title="New arena"
      intro="A workout everyone does every day, and karma on it."
      footer={
        <PrimaryButton
          label={busy ? 'Publishing…' : stake > 0 ? `Publish · put in ${stake}` : 'Publish'}
          disabled={!arena || busy || invalid !== null || refused === 'limit'}
          onPress={() => arena && onPublish(arena)}
        />
      }
    >
      <View className="gap-3">
        <View className="h-6 flex-row items-center justify-between">
          <Text className={mono}>EVERY DAY</Text>
          {picked && (
            <TextButton label="Change" color={colors.mark} onPress={() => setPicking(true)} edge />
          )}
        </View>
        {picked ? (
          <View className="gap-4 rounded-3xl border border-line bg-surface p-5">
            <Text className="font-sans text-3xl font-light tracking-tight text-chalk">
              {picked.entry.name}
            </Text>
            <View className="flex-row items-center gap-3 border-t border-line pt-4">
              {picked.entry.steps[0] && (
                <ExerciseFigure exercise={picked.entry.steps[0].exercise} size={22} />
              )}
              <Text className="flex-1 font-label text-xs tracking-widest text-muted">
                {entryWords(picked.entry)}
              </Text>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pick a challenge. One of yours, or build a new one"
            android_ripple={{ color: colors.line }}
            onPress={() => setPicking(true)}
            className="flex-row items-center gap-4 overflow-hidden rounded-3xl border border-dashed border-edge p-5"
          >
            <View className="size-12 items-center justify-center rounded-xl bg-line">
              <Icon name="add" size={24} color={colors.soft} />
            </View>
            <View className="flex-1 gap-1">
              <Text className="font-sans text-lg text-chalk">Pick a challenge</Text>
              <Text className="font-sans text-sm text-muted">One of yours, or build a new one</Text>
            </View>
          </Pressable>
        )}
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>DAYS</Text>
          <Text className={mono}>{end ? `ENDS ${dayLabel(end)}` : 'UNTIL ONE IS LEFT'}</Text>
        </View>
        <Segments
          choices={LENGTHS}
          value={length}
          label={(choice) => (choice === 0 ? '∞' : String(choice))}
          onChange={setLength}
        />
        <Text className="font-sans text-sm text-muted">{lengthNote(days)}</Text>
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>TAP A DAY TO START</Text>
          <Text className={mono}>{dayLabel(start)}</Text>
        </View>
        <StartCalendar today={today} start={start} days={days} onPick={setStart} />
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>EVERYONE PUTS IN</Text>
          <Text className={mono}>YOU HAVE {free}</Text>
        </View>
        <AmountInput
          value={stake}
          range={{ min: MIN_STAKE, max: MAX_STAKE, step: 5 }}
          limit={MAX_STAKE}
          labels={['KARMA']}
          name="Karma everyone puts in"
          onChange={(amount) => setStake(amount === 'max' ? MAX_STAKE : amount)}
        />
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>PEOPLE, AT MOST</Text>
          <Text className={mono}>{pot.sub}</Text>
        </View>
        <AmountInput
          value={size}
          range={{ min: 2, max: MAX_SIZE, step: 1 }}
          limit={MAX_SIZE}
          labels={['PEOPLE']}
          name="People, at most"
          onChange={(amount) => setSize(amount === 'max' ? MAX_SIZE : amount)}
        />
        <Text className="font-sans text-sm text-muted">{pot.line}</Text>
      </View>

      <View className="gap-3 border-t border-line pt-6">
        <Text className={mono}>YOUR ARENA</Text>
        <Text className="font-sans text-lg font-light leading-snug text-chalk">
          {picked
            ? arenaSummary({ name: picked.entry.name, size, stake, days, startsOn: start })
            : 'Pick a challenge first.'}
        </Text>
        {refused === 'limit' && (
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
        {problem && (
          <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-warn">
            {problem}
          </Text>
        )}
      </View>

      <ChallengePicker
        open={picking}
        own={choices.map(({ entry }) => entry)}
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
        open={refused === 'nickname'}
        onDismiss={onClear}
        onDone={() => arena && onPublish(arena)}
      />
    </Screen>
  );
}
