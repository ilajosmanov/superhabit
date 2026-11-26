import { Text, useWindowDimensions, View } from 'react-native';

import { resultWords } from '@/arenas/result-words';
import type { Result } from '@/arenas/contract';
import { useColors } from '@/components/colors';
import { KarmaScene } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { GUTTER, Screen } from '@/components/screen';
import { TextButton } from '@/components/text-button';

export function ArenaResult({
  result,
  onDone,
  onAgain,
  problem = null,
  busy,
}: {
  result: Result;
  problem?: string | null;
  busy: boolean;
  onDone: () => void;
  onAgain: () => void;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const words = resultWords(result);
  return (
    <Screen
      label={result.name.toUpperCase()}
      action={<Text className="font-label text-xs tracking-widest text-muted">{words.when}</Text>}
      footer={
        <View className="gap-2">
          {problem && (
            <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-warn">
              {problem}
            </Text>
          )}
          <PrimaryButton label="Done" disabled={busy} onPress={onDone} />
          <TextButton label="Start another like it" disabled={busy} onPress={onAgain} wide />
        </View>
      }
    >
      <View className="gap-10 pt-4">
        <KarmaScene width={width - 2 * GUTTER} picture={words.picture} />
        <View className="gap-3">
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.3}
            className="font-sans text-5xl font-extralight leading-tight tracking-tighter text-chalk"
          >
            {words.title}
          </Text>
          <Text className="font-sans text-base leading-normal text-soft">{words.text}</Text>
        </View>
        <View
          accessible
          accessibilityLabel={`${words.num} ${words.top} ${words.bottom}`.toLowerCase()}
          className="flex-row items-end gap-4"
        >
          <Text
            maxFontSizeMultiplier={1}
            className="font-sans text-9xl font-thin leading-numeral tracking-tighter"
            style={{ color: words.num.startsWith('−') ? colors.muted : colors.chalk }}
          >
            {words.num}
          </Text>
          <View className="gap-1.5 pb-3">
            <Text className="font-label text-xs tracking-widest text-chalk">{words.top}</Text>
            <Text className="font-label text-xs tracking-widest text-muted">{words.bottom}</Text>
          </View>
        </View>
      </View>
    </Screen>
  );
}
