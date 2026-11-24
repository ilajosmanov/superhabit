import { StyleSheet, Text, View } from 'react-native';

import { EmptyWeb } from './shape';
import { MIN_TRAINED_DAYS } from '@/coach/month';
import { notEnoughLine } from '@/coach/month-view';
import { useColors } from '@/components/colors';
import { ArmFigure } from '@/components/illustrations';
import { Screen } from '@/components/screen';
import { TonalButton } from '@/components/tonal-button';

const styles = StyleSheet.create({
  step: { width: 28, height: 28, borderRadius: 6 },
});

export function NotEnough({ trained, onPick }: { trained: number; onPick: () => void }) {
  const colors = useColors();
  return (
    <Screen>
      <View className="gap-10 pt-4">
        <View className="gap-6">
          <View
            accessible
            accessibilityLabel={`${trained} of ${MIN_TRAINED_DAYS} days trained`}
            className="gap-4"
          >
            <View className="flex-row items-center gap-2">
              <ArmFigure size={18} color={colors.muted} weight={2} />
              <Text className="font-label text-xs tracking-widest text-muted">YOUR COACH</Text>
            </View>
            <View className="-ml-2 flex-row items-end gap-4">
              <Text
                maxFontSizeMultiplier={1}
                className="font-sans text-[144px] font-extralight leading-numeral tracking-tighter text-chalk"
              >
                {trained}
              </Text>
              <View className="gap-2.5 pb-3">
                <Text className="font-label text-xs tracking-widest text-chalk">
                  OF {MIN_TRAINED_DAYS} DAYS TRAINED
                </Text>
                <View className="flex-row gap-1.5">
                  {Array.from({ length: MIN_TRAINED_DAYS }, (_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.step,
                        i < trained
                          ? { backgroundColor: colors.accent }
                          : { borderWidth: 1.5, borderColor: colors.edge },
                      ]}
                    />
                  ))}
                </View>
              </View>
            </View>
          </View>
          <Text className="font-sans text-xl leading-snug tracking-tight text-soft">
            {notEnoughLine(trained)}
          </Text>
        </View>
        <View className="gap-3">
          <Text className="font-label text-xs tracking-widest text-muted">YOUR SHAPE</Text>
          <EmptyWeb />
          <Text className="text-center font-label text-xs leading-relaxed tracking-wider text-subtle">
            EVERY EXERCISE YOU TRAIN ADDS A SPOKE
          </Text>
        </View>
        <TonalButton label="Pick a challenge" wide onPress={onPick} />
      </View>
    </Screen>
  );
}
