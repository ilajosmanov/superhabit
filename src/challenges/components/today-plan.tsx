import { Link, useRouter } from 'expo-router';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { ExerciseStack } from './exercise-stack';
import { UnavailableCard } from './unavailable-card';
import { useNow } from '@/components/today';
import type { TodayPlan, TodayRow } from '@/challenges/today-plan';
import { useColors } from '@/components/colors';
import { ReadyScene, RestingScene } from '@/components/illustrations';
import { Icon } from '@/components/icon';
import { GUTTER } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { exerciseName } from '@/workout/exercise-words';
import { minutesToMidnight } from '@/lib/day';

const LATE = 180;

// shortcut: dark from 20:00 to 05:00 by the clock, not by sunset; use the sun's times if it reads wrong.
const useNight = () => {
  const hour = new Date(useNow()).getHours();
  return hour >= 20 || hour < 5;
};

const listed = (t: TFunction<'challenges'>, names: readonly string[]) =>
  names.length < 2
    ? names.join('')
    : t('today.and', { names: names.slice(0, -1).join(', '), last: names.at(-1) });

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

function Count({ plan }: { plan: TodayPlan }) {
  const colors = useColors();
  const { t } = useTranslation('challenges');
  const minutes = minutesToMidnight(new Date(useNow()));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return (
    <View
      accessible
      accessibilityLabel={t('today.countLabel', {
        left: plan.left,
        total: plan.counted,
        time:
          h > 0
            ? t('today.timeHours', {
                hours: t('today.hours', { count: h }),
                minutes: t('today.minutes', { count: m }),
              })
            : t('today.minutes', { count: m }),
      })}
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
          {t('today.ofLeft', { count: plan.counted })}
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
          {h > 0
            ? t('today.clockHours', { h, m: String(m).padStart(2, '0') })
            : t('today.clockMinutes', { m })}
        </Text>
        <Text className="font-label text-xs tracking-widest text-muted">
          {t('today.toMidnight')}
        </Text>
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

function Row({ row }: { row: TodayRow }) {
  const colors = useColors();
  const { t } = useTranslation('challenges');
  const open = row.state === 'due' || row.state === 'started';
  const line =
    row.state === 'rest'
      ? t('today.restDay')
      : row.state === 'done'
        ? t('today.doneToday')
        : t('today.taskToday', { task: row.task });
  return (
    <Link
      href={{ pathname: '/challenge/[id]', params: { id: row.challengeId, run: row.runId } }}
      asChild
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t('today.rowLabel', {
          name: row.name,
          line,
          day: row.day,
          days: row.days,
        })}
        android_ripple={{ color: colors.line }}
        className="gap-4 overflow-hidden rounded-2xl border border-line px-4 py-4 ios:active:opacity-70"
        style={{ backgroundColor: open ? colors.surface : undefined }}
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
          <Icon name={STATE_ICON[row.state]} size={20} color={open ? colors.chalk : colors.muted} />
        </View>
        {open && row.bars.length > 0 && <Bars bars={row.bars} />}
        <Text className="font-label text-xs tracking-widest text-muted">
          {t('today.dayOf', { day: row.day, days: row.days })}
        </Text>
      </Pressable>
    </Link>
  );
}

export function AllDone({ plan, intro }: { plan: TodayPlan; intro?: string }) {
  const { width } = useWindowDimensions();
  const { t } = useTranslation('challenges');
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
          {done.length > 0 ? t('today.allDone') : t('today.restDay')}
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          {done.length > 0
            ? t('today.nothingLeft', { names: listed(t, done) })
            : t('today.rests', { count: resting.length, names: listed(t, resting) })}
        </Text>
        {intro && <Text className="font-sans text-base leading-normal text-soft">{intro}</Text>}
      </View>
      {tomorrow && (
        <View
          accessible
          accessibilityLabel={
            tomorrow.sets > 0
              ? t('today.tomorrowLabel', {
                  exercises: tomorrow.exercises.map((id) => exerciseName(id)).join(', '),
                  sets: t('today.sets', { count: tomorrow.sets }),
                })
              : t('today.tomorrowRest')
          }
          className="h-16 flex-row items-center gap-4 border-y border-line"
        >
          <Text className="flex-1 font-label text-xs tracking-widest text-muted">
            {t('today.tomorrow')}
          </Text>
          {tomorrow.sets > 0 ? (
            <>
              <ExerciseStack exercises={tomorrow.exercises} />
              <Text className="font-sans text-base text-soft">
                {t('today.sets', { count: tomorrow.sets })}
              </Text>
            </>
          ) : (
            <Text className="font-sans text-base text-soft">{t('today.restDay')}</Text>
          )}
        </View>
      )}
    </View>
  );
}

export function NothingPlanned() {
  const router = useRouter();
  const colors = useColors();
  const { t } = useTranslation('challenges');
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
          {t('today.nothingPlanned')}
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          {t('today.nothingPlannedText')}
        </Text>
        <TextButton
          start
          label={t('today.find')}
          trailing="arrow_forward"
          color={colors.accent}
          onPress={() => router.navigate('/challenges')}
          style={{ alignSelf: 'flex-start', marginTop: -8 }}
        />
      </View>
    </View>
  );
}
