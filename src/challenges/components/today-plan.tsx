import { Link, router } from 'expo-router';
import { Text, View, useWindowDimensions } from 'react-native';

import { ExerciseRow } from './exercise-row';
import { ExerciseStack } from './exercise-stack';
import { UnavailableCard } from './unavailable-card';
import { Fill } from './session-plan';
import { useNow } from '@/components/today';
import type { TodayPlan, TodayRow } from '@/challenges/today-plan';
import { useColors } from '@/components/colors';
import { ReadyScene, RestingScene } from '@/components/illustrations';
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
          className="font-sans text-6xl font-thin leading-none tracking-tighter text-chalk"
        >
          {plan.left}
        </Text>
        <Text className="font-mono text-xs tracking-widest text-muted">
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
        <Text className="font-mono text-xs tracking-widest text-muted">TO MIDNIGHT</Text>
      </View>
    </View>
  );
}

function Row({ row }: { row: TodayRow }) {
  return (
    // The run too: several runs of one challenge each open their own.
    <Link
      href={{ pathname: '/challenge/[id]', params: { id: row.challengeId, run: row.runId } }}
      asChild
    >
      <ExerciseRow
        accessibilityRole="link"
        accessibilityLabel={`${row.name}, day ${row.day} of ${row.days}, ${row.status.toLowerCase()}`}
        name={row.name}
        line={row.status}
        icon={row.state === 'done' ? 'check' : undefined}
        steps={steps(row.exercises)}
        amount={row.day}
        unit={`OF ${row.days}`}
      >
        {row.sets.length > 0 && (
          <View className="flex-row gap-1">
            {row.sets.map((share, i) => (
              <View key={i} className="flex-1">
                <Fill share={share} height={6} />
              </View>
            ))}
          </View>
        )}
      </ExerciseRow>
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
          <Text className="flex-1 font-mono text-xs tracking-widest text-muted">TOMORROW</Text>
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
