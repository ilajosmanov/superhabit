import { Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { ExerciseFigure, SadFigure } from '@/components/illustrations';
import { Screen } from '@/components/screen';

type Day = 'done' | 'today' | 'missed' | 'gone';

const PEOPLE: Day[][] = [
  ['done', 'done', 'done', 'done', 'today'],
  ['done', 'done', 'done', 'done', 'today'],
  ['done', 'done', 'missed', 'gone', 'gone'],
  ['done', 'done', 'done', 'done', 'today'],
];

function Contest() {
  const colors = useColors();
  const fill = {
    done: colors.accent,
    today: colors.line,
    missed: 'transparent',
    gone: 'transparent',
  };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Four people doing the same squat challenge side by side. Three are still in; one missed a day and sits out."
      className="h-48 overflow-hidden rounded-2xl"
      style={{
        backgroundImage: `radial-gradient(ellipse at 30% 20%, ${colors.surface} 0%, ${colors.ground} 70%)`,
      }}
    >
      <View className="absolute top-3 left-5 flex-row items-baseline gap-2.5">
        <Text className="font-sans text-6xl font-extralight tracking-tighter text-chalk">3</Text>
        <Text className="font-label text-xs tracking-widest text-muted">STILL IN</Text>
      </View>
      <View className="absolute inset-x-5 bottom-5 flex-row justify-around">
        {PEOPLE.map((days, i) => {
          const out = days.includes('missed');
          return (
            <View key={i} className="items-center gap-2">
              {out ? (
                <SadFigure size={56} color={colors.faint} />
              ) : (
                <ExerciseFigure exercise="squat" size={56} />
              )}
              <View className="flex-row gap-1">
                {days.map((day, d) => (
                  <View
                    key={d}
                    className="size-2 rounded-xs"
                    style={{
                      backgroundColor: fill[day],
                      borderWidth: day === 'missed' ? 1 : 0,
                      borderColor: colors.faint,
                    }}
                  />
                ))}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function ArenasComing() {
  return (
    <Screen
      label="ARENAS"
      title="Arenas are coming"
      intro="Take on a challenge together with friends. Miss a day and you're out."
    >
      <Contest />
    </Screen>
  );
}
