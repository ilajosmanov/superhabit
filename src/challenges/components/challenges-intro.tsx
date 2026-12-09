import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Carousel, type Slide } from '@/components/carousel';
import { useColors } from '@/components/colors';
import { ExerciseFigure } from '@/components/illustrations';
import { GUTTER } from '@/components/screen';
import { lit } from '@/theme';

import { PLOTS, SHAPES } from './shape-picker';

const TILE_GAP = 10;
const PLOT_SCALE = 0.7;
const DAYS = 14;
const DONE_DAYS = 3;

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
  tile: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 10,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  plot: { height: 40, justifyContent: 'flex-end' },
  scaled: { transform: [{ scale: PLOT_SCALE }], transformOrigin: 'left bottom' },
  days: { flexDirection: 'row', gap: 5 },
  day: { width: 15, height: 15, borderRadius: 4 },
  start: { height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});

function Shapes({ width }: { width: number }) {
  const colors = useColors();
  const side = (width - 2 * TILE_GAP) / 3;
  return (
    <View style={[styles.tiles, { width }]}>
      {SHAPES.map(({ key, name }) => (
        <View
          key={key}
          style={[
            styles.tile,
            {
              width: side,
              height: side,
              borderColor: key === 'sets' ? colors.accent : colors.line,
            },
          ]}
        >
          <View style={styles.plot}>
            <View style={styles.scaled}>{PLOTS[key]}</View>
          </View>
          <Text numberOfLines={1} className="font-sans text-sm text-chalk">
            {name}
          </Text>
        </View>
      ))}
      <View
        style={[
          styles.tile,
          {
            width: side,
            height: side,
            borderColor: colors.line,
            borderStyle: 'dashed',
            justifyContent: 'center',
          },
        ]}
      >
        <Text className="text-center font-sans text-sm text-muted">or copy one of ours</Text>
      </View>
    </View>
  );
}

function Row({ name, value, mark = false }: { name: string; value: string; mark?: boolean }) {
  const colors = useColors();
  return (
    <View className="flex-row items-center justify-between border-b border-line py-3.5">
      <Text className="font-sans text-lg text-chalk">{name}</Text>
      <Text
        className="font-sans text-2xl font-light"
        style={{ color: mark ? colors.accent : colors.chalk }}
      >
        {value}
      </Text>
    </View>
  );
}

function Numbers({ width }: { width: number }) {
  return (
    <View style={{ width }}>
      <Text className="pb-1 font-label text-xs tracking-widest text-muted">SQUATS · 5 SETS</Text>
      <Row name="Reps per set" value="20" mark />
      <Row name="Rest between" value="60 s" />
      <Row name="Length" value="30 days" />
      <Text className="pt-3 font-label text-xs tracking-widest text-faint">
        TAP ANY NUMBER TO CHANGE IT
      </Text>
    </View>
  );
}

function Joined({ width }: { width: number }) {
  const colors = useColors();
  return (
    <View style={{ width }} className="gap-2.5">
      <Text className="font-label text-xs tracking-widest text-muted">YOURS</Text>
      <View className="gap-3.5 rounded-[20px] border border-line bg-surface p-4">
        <View className="flex-row items-center justify-between">
          <View className="gap-1">
            <Text className="font-sans text-xl tracking-tight text-chalk">Squat sets</Text>
            <Text className="font-label text-xs tracking-widest text-muted">
              DAY 4 OF 30 · 5 × 20
            </Text>
          </View>
          <ExerciseFigure exercise="squat" size={32} />
        </View>
        <View style={styles.days}>
          {Array.from({ length: DAYS }, (_, day) => (
            <View
              key={day}
              style={[
                styles.day,
                day === DONE_DAYS
                  ? { borderWidth: 1.5, borderColor: colors.chalk }
                  : { backgroundColor: day < DONE_DAYS ? colors.accent : colors.line },
              ]}
            />
          ))}
        </View>
        <View style={[styles.start, lit, { backgroundColor: colors.accent }]}>
          <Text className="font-sans text-base font-semibold text-ink">Start today’s set</Text>
        </View>
      </View>
    </View>
  );
}

function useSlides(): Slide[] {
  const { width } = useWindowDimensions();
  const wide = width - 2 * GUTTER;
  return [
    {
      visual: <Shapes width={wide} />,
      title: 'Pick a shape',
      line: 'One exercise, sets, a circuit, a ladder or a slow build-up.',
    },
    {
      visual: <Numbers width={wide - 12} />,
      title: 'Make the numbers yours',
      line: 'Set reps, rest and how many days. Change any of them later.',
    },
    {
      visual: <Joined width={wide - 12} />,
      title: 'Join and show up',
      line: 'Pick your rest days and start. Each day it waits for you on Home.',
    },
  ];
}

export function ChallengesIntro({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: () => void;
}) {
  return (
    <Carousel
      label="HOW CHALLENGES WORK"
      slides={useSlides()}
      skip={{ label: 'Not now', onPress: onClose }}
      finish={{ label: 'Create a challenge', onPress: onCreate }}
      second={{ label: 'Browse challenges first', onPress: onClose }}
      inTab
    />
  );
}
