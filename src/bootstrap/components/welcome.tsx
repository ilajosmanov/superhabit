import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';

import { useLibrary } from '@/challenges/library-live';
import { Carousel, type Slide } from '@/components/carousel';
import { useColors } from '@/components/colors';
import { CameraScene, KarmaScene, TrackedFigure } from '@/components/illustrations';
import { GUTTER } from '@/components/screen';
import { introSeen, keepIntroSeen } from '@/storage/intro-seen';

const FADE_OUT = FadeOut.duration(300);

const WEEKS = 5;
const TRAINED_FROM = 3;
const TODAY = 31;
const SQUARE = 38;

const styles = StyleSheet.create({
  grid: { gap: 6 },
  week: { flexDirection: 'row', gap: 6 },
  square: { width: SQUARE, height: SQUARE, borderRadius: 8 },
});

function RepCount() {
  const colors = useColors();
  return (
    <View className="flex-row items-center gap-8">
      <TrackedFigure fit="on" width={110} />
      <View className="gap-1.5">
        <Text className="font-label text-xs tracking-widest text-muted">SQUATS</Text>
        <Text className="font-sans text-8xl font-extralight tracking-tighter text-chalk">12</Text>
        <Text className="font-label text-xs tracking-widest" style={{ color: colors.accent }}>
          COACH: “TWELVE”
        </Text>
        <Text className="font-label text-xs tracking-widest" style={{ color: colors.warn }}>
          1 NO-REP
        </Text>
      </View>
    </View>
  );
}

function StreakSquares() {
  const colors = useColors();
  return (
    <View style={styles.grid}>
      {Array.from({ length: WEEKS }, (_, week) => (
        <View key={week} style={styles.week}>
          {Array.from({ length: 7 }, (_, weekday) => {
            const day = week * 7 + weekday;
            const later = day > TODAY;
            return (
              <View
                key={weekday}
                style={[
                  styles.square,
                  later
                    ? { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.line }
                    : {
                        backgroundColor: day >= TRAINED_FROM ? colors.accent : colors.surface,
                        borderWidth: day === TODAY ? 2 : 0,
                        borderColor: colors.chalk,
                      },
                ]}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

function useSlides(): Slide[] {
  const { width } = useWindowDimensions();
  const wide = width - 2 * GUTTER;
  return [
    {
      visual: <CameraScene width={wide} />,
      title: 'Your phone counts every rep',
      line: 'Lean it against something, step back and move. The camera does the counting.',
    },
    {
      visual: <RepCount />,
      title: 'Only full reps count',
      line: 'A voice coach counts out loud and calls a no-rep when form slips.',
    },
    {
      visual: <StreakSquares />,
      title: 'One set a day keeps your streak',
      line: 'Join a challenge and train daily. Every day you train turns amber.',
    },
    {
      visual: <KarmaScene width={wide} picture="duel" />,
      title: 'Take on friends in arenas',
      line: 'Put karma on a challenge. Whoever stays in to the end splits the pot.',
    },
  ];
}

function WelcomeCarousel({ onDone }: { onDone: () => void }) {
  const done = { label: 'Skip', onPress: onDone };
  return (
    <Carousel
      label="REPREPGO"
      slides={useSlides()}
      skip={done}
      finish={{ label: 'Start training', onPress: onDone }}
    />
  );
}

export function Welcome() {
  const { runs, workouts } = useLibrary();
  const [shown, setShown] = useState(
    () => !introSeen('welcome') && runs.length === 0 && workouts.length === 0,
  );
  if (!shown) return null;
  return (
    <Animated.View style={StyleSheet.absoluteFill} exiting={FADE_OUT}>
      <WelcomeCarousel
        onDone={() => {
          keepIntroSeen('welcome');
          setShown(false);
        }}
      />
    </Animated.View>
  );
}
