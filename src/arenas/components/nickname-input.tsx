import { Text, TextInput, View } from 'react-native';

import { useColors } from '@/components/colors';

export const SHAPE = {
  short: 'At least 3 characters.',
  long: '20 characters at most.',
  start: 'Start with a letter.',
  characters: 'Letters, digits, dots and underscores only.',
} as const;

export function NicknameInput({
  label,
  value,
  tint,
  autoFocus = false,
  returnKeyType,
  onChange,
  onSubmit,
}: {
  label: string;
  value: string;
  tint: string;
  autoFocus?: boolean;
  returnKeyType: 'next' | 'done';
  onChange: (typed: string) => void;
  onSubmit: () => void;
}) {
  const colors = useColors();
  return (
    <>
      <Text className="font-label text-xs tracking-widest" style={{ color: tint }}>
        {label.toUpperCase()}
      </Text>
      <View className="h-14 justify-center rounded-2xl border-2 px-4" style={{ borderColor: tint }}>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={(typed) => onChange(typed.replace(/\s/g, ''))}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={24}
          returnKeyType={returnKeyType}
          submitBehavior={returnKeyType === 'done' ? 'submit' : undefined}
          onSubmitEditing={onSubmit}
          cursorColor={colors.mark}
          selectionColor={colors.line}
          maxFontSizeMultiplier={1.2}
          className="h-8 p-0 font-sans text-xl text-chalk"
        />
      </View>
    </>
  );
}
