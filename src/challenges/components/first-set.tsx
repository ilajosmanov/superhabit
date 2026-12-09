import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { ONE_GO } from '@/challenges/one-go';
import { useColors } from '@/components/colors';
import { Screen } from '@/components/screen';
import { TextButton } from '@/components/text-button';

import { ExerciseTile } from './exercise-tile';

export function FirstSet() {
  const router = useRouter();
  const colors = useColors();
  return (
    <Screen
      title="Your first set"
      intro="Pick an exercise. Lean your phone against something, step back, and do as many clean reps as you can."
    >
      <View className="flex-row flex-wrap" style={{ gap: 8 }}>
        {ONE_GO.map((exercise) => (
          <ExerciseTile
            key={exercise}
            exercise={exercise}
            onPress={() => router.replace({ pathname: '/workout/[id]', params: { id: exercise } })}
          />
        ))}
      </View>
      <TextButton
        start
        label="Or find a challenge"
        trailing="arrow_forward"
        color={colors.accent}
        onPress={() => router.navigate('/challenges')}
        style={{ alignSelf: 'flex-start', marginTop: -8 }}
      />
    </Screen>
  );
}
