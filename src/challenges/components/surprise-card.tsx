import { Pressable, Text, View, type ViewStyle } from 'react-native';

import { ExerciseStack } from './exercise-stack';
import { useSurprise } from './surprise-sheet';
import { ONE_GO } from '@/challenges/one-go';
import { DieFigure } from '@/components/illustrations';
import { lit } from '@/theme';
import { useColors } from '@/components/colors';

export function SurpriseCard({ style }: { style?: ViewStyle }) {
  const colors = useColors();
  const surprise = useSurprise();
  return (
    <View
      className="overflow-hidden rounded-3xl border border-line"
      style={[
        {
          backgroundImage: `radial-gradient(ellipse at 85% 15%, ${colors.accent}1F 0%, ${colors.accent}00 55%), radial-gradient(ellipse at 85% 15%, ${colors.surface} 0%, ${colors.ground} 70%)`,
        },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Surprise me: a random exercise, once"
        android_ripple={{ color: colors.line }}
        onPress={surprise.pick}
        className="grow gap-5 p-5 ios:active:opacity-70"
      >
        <View className="flex-row justify-between">
          <Text className="font-label text-xs tracking-widest text-muted">SURPRISE ME</Text>
          <Text className="font-label text-xs tracking-widest text-muted">ONE GO</Text>
        </View>

        <View className="grow flex-row items-end justify-between gap-3">
          <Text className="font-sans text-3xl font-light leading-none tracking-tight text-chalk">
            A random set,{'\n'}right now
          </Text>
          <DieFigure size={88} weight={0.7} />
        </View>

        <View className="flex-row items-center justify-between border-t border-line pt-4">
          <ExerciseStack exercises={ONE_GO} />
          <View className="h-11 justify-center rounded-full bg-accent px-6" style={lit}>
            <Text className="font-sans text-base font-semibold tracking-tight text-ink">Start</Text>
          </View>
        </View>
      </Pressable>
      {surprise.sheet}
    </View>
  );
}
