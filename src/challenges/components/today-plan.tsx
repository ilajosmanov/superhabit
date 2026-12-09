import { useNetworkState } from 'expo-network';
import { Link, useRouter } from 'expo-router';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';

import { ExerciseStack } from './exercise-stack';
import { UnavailableCard } from './unavailable-card';
import { useNight, useNow } from '@/components/today';
import { rowHref, type TodayPlan, type TodayRow } from '@/challenges/today-plan';
import { useColors } from '@/components/colors';
import { ReadyScene, RestingScene } from '@/components/illustrations';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { GUTTER } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { EXERCISES } from '@/exercises/registry';
import { minutesToMidnight } from '@/lib/day';

const LATE = 180;

const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export function TodayList({ plan }: { plan: TodayPlan }) {
  const offline = useNetworkState().isInternetReachable === false;
  return (
    <View className="gap-4">
      {plan.counted > 0 && <Count plan={plan} />}
      <View className="gap-2.5">
        {plan.rows.map((row) => (
          <Row key={row.runId} row={row} offline={offline && row.arenaId !== null} />
        ))}
        {plan.outdated.map((entry) => (
          <UnavailableCard key={entry.runId} entry={entry} />
        ))}
      </View>
    </View>
  );
}

function Count({ plan }: { plan: TodayPlan }) {
  const colors = useColors();
  const minutes = minutesToMidnight(new Date(useNow()));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return (
    <View
      accessible
      accessibilityLabel={`${plan.left} of ${plan.counted} left today, ${h > 0 ? `${h} ${h === 1 ? 'hour' : 'hours'} ` : ''}${m} ${m === 1 ? 'minute' : 'minutes'} to midnight`}
      className="flex-row items-end justify-between gap-3"
    >
      <View className="flex-row items-baseline gap-3">
        <Text
          maxFontSizeMultiplier={1}
          className="font-sans text-6xl font-thin leading-numeral tracking-tighter text-chalk"
        >
          {plan.left}
        </Text>
        <Text className="font-label text-xs tracking-widest text-muted">
          OF {plan.counted} LEFT TODAY
        </Text>
      </View>
      <View className="items-end gap-1 pb-3">
        <Text
          maxFontSizeMultiplier={1.3}
          className="font-sans text-xl font-light tracking-tight"
          style={{
            color: minutes < LATE ? colors.mark : colors.chalk,
            fontVariant: ['tabular-nums'],
          }}
        >
          {h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`}
        </Text>
        <Text className="font-label text-xs tracking-widest text-muted">TO MIDNIGHT</Text>
      </View>
    </View>
  );
}

const STATE_ICON = {
  due: 'arrow_forward',
  started: 'arrow_forward',
  done: 'check',
  rest: 'remove',
} as const;

function Bars({ bars }: { bars: readonly number[] }) {
  return (
    <View className="flex-row gap-1" aria-hidden>
      {bars.map((share, i) => (
        <View key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
          {share > 0 && <View className="h-full bg-accent" style={{ width: `${share * 100}%` }} />}
        </View>
      ))}
    </View>
  );
}

function Row({ row, offline }: { row: TodayRow; offline: boolean }) {
  const colors = useColors();
  const open = row.state === 'due' || row.state === 'started';
  const line = offline
    ? 'Arenas need an internet connection'
    : row.state === 'rest'
      ? 'Rest day'
      : row.state === 'done'
        ? 'Done today'
        : `${row.task} today`;
  return (
    <View
      className="overflow-hidden rounded-2xl border border-line"
      style={{ backgroundColor: open ? colors.surface : undefined }}
    >
      <Link href={rowHref(row)} asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${row.name}${row.origin === 'coach' ? ', from your coach' : ''}, ${line}, day ${row.day} of ${row.days}`}
          android_ripple={{ color: colors.line }}
          className="gap-4 px-4 py-4 ios:active:opacity-70"
        >
          <View className="flex-row items-center gap-4">
            <ExerciseStack exercises={row.exercises} />
            <View className="min-w-0 flex-1 gap-1">
              <Text
                numberOfLines={1}
                className="font-sans text-lg tracking-tight"
                style={{ color: open ? colors.chalk : colors.muted }}
              >
                {row.name}
              </Text>
              <Text
                className="font-sans text-base"
                style={{ color: open ? colors.soft : colors.muted }}
              >
                {line}
              </Text>
            </View>
            <Icon
              name={STATE_ICON[row.state]}
              size={20}
              color={open ? colors.chalk : colors.muted}
            />
          </View>
          {open && row.bars.length > 0 && <Bars bars={row.bars} />}
          <Text className="font-label text-xs tracking-widest text-muted">
            DAY {row.day} OF {row.days}
            {row.origin === 'coach' && ' · FROM COACH'}
          </Text>
        </Pressable>
      </Link>
    </View>
  );
}

export function AllDone({ plan, intro }: { plan: TodayPlan; intro?: string }) {
  const { width } = useWindowDimensions();
  const night = useNight();
  const done = plan.rows.filter(({ state }) => state === 'done').map(({ name }) => name);
  const resting = plan.rows.filter(({ state }) => state === 'rest').map(({ name }) => name);
  return (
    <View className="gap-6">
      <RestingScene width={width - 2 * GUTTER} night={night} />
      <View className="gap-3">
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
          className="font-sans text-5xl font-extralight leading-tight tracking-tighter text-chalk"
        >
          {done.length > 0 ? 'All done today' : 'Rest day'}
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          {done.length > 0
            ? `${listed(done)}. Nothing left until tomorrow.`
            : `${listed(resting)} ${resting.length === 1 ? 'rests' : 'rest'} today.`}
        </Text>
        {intro && <Text className="font-sans text-base leading-normal text-soft">{intro}</Text>}
      </View>
      <Tomorrow plan={plan} />
    </View>
  );
}

export function Tomorrow({ plan: { tomorrow } }: { plan: TodayPlan }) {
  if (!tomorrow) return null;
  return (
    <View
      accessible
      accessibilityLabel={
        tomorrow.sets > 0
          ? `Tomorrow: ${tomorrow.exercises.map((id) => EXERCISES[id].name).join(', ')}, ${tomorrow.sets} ${tomorrow.sets === 1 ? 'set' : 'sets'}`
          : 'Tomorrow: rest day'
      }
      className="h-16 flex-row items-center gap-4 border-y border-line"
    >
      <Text className="flex-1 font-label text-xs tracking-widest text-muted">TOMORROW</Text>
      {tomorrow.sets > 0 ? (
        <>
          <ExerciseStack exercises={tomorrow.exercises} />
          <Text className="font-sans text-base text-soft">
            {tomorrow.sets} {tomorrow.sets === 1 ? 'set' : 'sets'}
          </Text>
        </>
      ) : (
        <Text className="font-sans text-base text-soft">Rest day</Text>
      )}
    </View>
  );
}

export function NothingPlanned({ untrained = false }: { untrained?: boolean }) {
  const router = useRouter();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const night = useNight();
  return (
    <View className="gap-6">
      <ReadyScene width={width - 2 * GUTTER} night={night} />
      <View className="gap-3">
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
          className="font-sans text-5xl font-extralight leading-tight tracking-tighter text-chalk"
        >
          Nothing planned
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          {untrained
            ? 'Start with one set: pick an exercise and the camera counts your reps. Join a challenge to plan your days.'
            : "Join a challenge and each of its days shows up here: what's left, and the time to do it."}
        </Text>
        {untrained && (
          <PrimaryButton label="Do your first set" onPress={() => router.push('/first-set')} />
        )}
        <TextButton
          start
          label="Find a challenge"
          trailing="arrow_forward"
          color={colors.accent}
          onPress={() => router.navigate('/challenges')}
          style={{ alignSelf: 'flex-start', marginTop: -8 }}
        />
      </View>
    </View>
  );
}
