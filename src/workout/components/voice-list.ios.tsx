import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Radio } from '@/components/radio';

type VoiceLine = {
  key: string;
  name: string;
  note: string | null;
  selected: boolean;
  onPress: () => void;
};

const row = StyleSheet.create({
  voice: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 },
  words: { flex: 1 },
  pressed: { opacity: 0.7 },
});

export function VoiceList({ lines }: { lines: readonly VoiceLine[] }) {
  return (
    <View accessibilityRole="radiogroup">
      {lines.map((line) => (
        <Pressable
          key={line.key}
          accessibilityRole="radio"
          accessibilityLabel={line.name}
          accessibilityState={{ checked: line.selected }}
          onPress={line.onPress}
          style={({ pressed }) => [row.voice, pressed && row.pressed]}
        >
          <Radio selected={line.selected} />
          <View style={row.words}>
            <Text className="font-sans text-lg tracking-tight text-chalk">{line.name}</Text>
            {line.note !== null && (
              <Text className="font-sans text-sm text-muted">{line.note}</Text>
            )}
          </View>
        </Pressable>
      ))}
    </View>
  );
}
