import { Text, View } from 'react-native';

export function Tag({ label }: { label: string }) {
  return (
    <View className="rounded-full border border-edge px-2 py-0.5">
      <Text className="font-label text-xs tracking-wider text-soft">{label}</Text>
    </View>
  );
}
