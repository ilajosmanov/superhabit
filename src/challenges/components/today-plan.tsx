import { Link, useRouter } from 'expo-router';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';

import { ExerciseStack } from './exercise-stack';
import { UnavailableCard } from './unavailable-card';
import { useNow } from '@/components/today';
import type { TodayPlan, TodayRow } from '@/challenges/today-plan';
import { useColors } from '@/components/colors';
import { ReadyScene, RestingScene } from '@/components/illustrations';
import { Icon } from '@/components/icon';
import { GUTTER } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { minutesToMidnight } from '@/lib/day';

// Under three hours to midnight the time left turns amber: the evening is when a day slips.
const LATE = 180;

// shortcut: dark from 20:00 to 05:00 by the clock, not by sunset; use the sun's times if it reads wrong.
const useNight = () => {
  const hour = new Date(useNow()).getHours();
  return hour >= 20 || hour < 5;
};

const steps = (exercises: readonly ExerciseId[]) =>
  exercises.map((exercise) => ({ exercise, name: EXERCISES[exercise].name }));

/** "A", "A and B", "A, B and C". */
const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * Board 33b: how many of today's challenges are left and the time to midnight, then a row per run you're
 * in, what's left first, and any run that needs an app update. Each row opens its challenge page; its bars
 * are today's sets.
 */
export function TodayList({ plan }: { plan: TodayPlan }) {
  return (
    <View className="gap-4">
      {plan.counted > 0 && <Count plan={plan} />}
      <View className="gap-2.5">
        {plan.rows.map((row) => (
          <Row key={row.runId} row={row} />
        ))}
        {plan.outdated.map((entry) => (
          <UnavailableCard key={entry.runId} entry={entry} />
        ))}
      </View>
    </View>
  );
}

/** "2 OF 3 LEFT TODAY", and the time to midnight; read as one sentence. */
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
      {/* The time is a value, not a label: read at a glance in the sans voice, its unit tight to the number
          ("7h 08m"), the words under it in the label voice. Colour by style: swapping classes remounts the
          view (NativeWind). */}
      {/* Lifted by the numeral's descent, so "TO MIDNIGHT" shares a line with "LEFT TODAY". */}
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

/** The icon closing a row, by today's state: due or started goes on, done is ticked, rest is a dash. */
const STATE_ICON = {
  due: 'arrow_forward',
  started: 'arrow_forward',
  done: 'check',
  rest: 'remove',
} as const;

/**
 * Today's sets as bars (8 px, a step up from the design's 6 for reading): a finished set is amber, the
 * one you're on is outlined amber and fills as you go, the rest wait on the line colour.
 */
function SetBars({ sets }: { sets: readonly number[] }) {
  const colors = useColors();
  const current = sets.findIndex((share) => share < 1);
  return (
    <View className="flex-row gap-1" aria-hidden>
      {sets.map((share, i) => (
        <View
          key={i}
          className="h-2 flex-1 overflow-hidden rounded-full"
          style={
            share >= 1
              ? { backgroundColor: colors.accent }
              : i === current
                ? { borderWidth: 1, borderColor: colors.accent }
                : { backgroundColor: colors.line }
          }
        >
          {i === current && share > 0 && (
            <View className="h-full bg-accent" style={{ width: `${share * 100}%` }} />
          )}
        </View>
      ))}
    </View>
  );
}

/**
 * A run on Home (board HomeList): the whole card opens the challenge, so it carries no button. What today asks leads ("20 reps today"), a trailing icon says the
 * state, done and resting runs dim, then today's sets and the day of the run, small.
 */
function Row({ row }: { row: TodayRow }) {
  const colors = useColors();
  const open = row.state === 'due' || row.state === 'started';
  const line =
    row.state === 'rest' ? 'Rest day' : row.state === 'done' ? 'Done today' : `${row.task} today`;
  return (
    // The run too: several runs of one challenge each open their own.
    <Link
      href={{ pathname: '/challenge/[id]', params: { id: row.challengeId, run: row.runId } }}
      asChild
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${row.name}, ${line}, day ${row.day} of ${row.days}`}
        android_ripple={{ color: colors.line }}
        className="gap-4 overflow-hidden rounded-2xl border border-line px-4 py-4 ios:active:opacity-70"
        style={{ backgroundColor: open ? colors.surface : undefined }}
      >
        <View className="flex-row items-center gap-4">
          <ExerciseStack steps={steps(row.exercises)} />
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
          <Icon name={STATE_ICON[row.state]} size={20} color={open ? colors.chalk : colors.muted} />
        </View>
        {open && row.sets.length > 0 && <SetBars sets={row.sets} />}
        <Text className="font-label text-xs tracking-widest text-muted">
          DAY {row.day} OF {row.days}
        </Text>
      </Pressable>
    </Link>
  );
}

/**
 * Board 33c: nothing is left today. Someone resting on a mat as the sun sets (the moon after dark), what
 * you finished (or that it's a rest day), and what tomorrow holds.
 */
export function AllDone({ plan, intro }: { plan: TodayPlan; intro?: string }) {
  const { width } = useWindowDimensions();
  const night = useNight();
  const done = plan.rows.filter(({ state }) => state === 'done').map(({ name }) => name);
  const resting = plan.rows.filter(({ state }) => state === 'rest').map(({ name }) => name);
  const { tomorrow } = plan;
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
      {tomorrow && (
        <View
          accessible
          accessibilityLabel={
            tomorrow.sets > 0
              ? `Tomorrow: ${steps(tomorrow.exercises)
                  .map(({ name }) => name)
                  .join(', ')}, ${tomorrow.sets} ${tomorrow.sets === 1 ? 'set' : 'sets'}`
              : 'Tomorrow: rest day'
          }
          className="h-16 flex-row items-center gap-4 border-y border-line"
        >
          <Text className="flex-1 font-label text-xs tracking-widest text-muted">TOMORROW</Text>
          {tomorrow.sets > 0 ? (
            <>
              <ExerciseStack steps={steps(tomorrow.exercises)} />
              <Text className="font-sans text-base text-soft">
                {tomorrow.sets} {tomorrow.sets === 1 ? 'set' : 'sets'}
              </Text>
            </>
          ) : (
            <Text className="font-sans text-base text-soft">Rest day</Text>
          )}
        </View>
      )}
    </View>
  );
}

/** No run going: someone stretching as the day starts, what joining a challenge brings here, and the way
 * to the catalog. */
export function NothingPlanned() {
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
          Join a challenge and each of its days shows up here: what&apos;s left, and the time to do
          it.
        </Text>
        {/* Up into the 48dp target's own padding, so the link sits under the line it finishes. */}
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
