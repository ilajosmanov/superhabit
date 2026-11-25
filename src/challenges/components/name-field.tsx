import { useRef, useState } from 'react';
import { TextInput, View, type TextInputInstance } from 'react-native';
import { t } from 'i18next';

import { IconButton } from '@/components/icon-button';
import { useColors } from '@/components/colors';

export function NameField({
  name,
  auto,
  onChange,
}: {
  name: string | null;
  auto: string;
  onChange: (name: string | null) => void;
}) {
  const colors = useColors();
  const [typing, setTyping] = useState<string | null>(null);
  const focused = typing !== null;
  const field = useRef<TextInputInstance>(null);
  const shown = typing ?? name ?? auto;
  return (
    <View className="gap-1">
      <View className="flex-row items-center gap-3">
        <TextInput
          ref={field}
          accessibilityLabel={t('challenges:misc.nameLabel')}
          value={shown}
          onChangeText={(typed) => {
            const text = typed.replace(/\s*\n\s*/g, ' ');
            setTyping(text);
            onChange(text.trim() === '' || text.trim() === auto ? null : text.trim());
          }}
          onFocus={() => setTyping(name ?? auto)}
          onBlur={() => setTyping(null)}
          maxLength={40}
          autoCapitalize="sentences"
          autoCorrect={false}
          returnKeyType="done"
          cursorColor={colors.mark}
          selectionColor={colors.line}
          selectionHandleColor={colors.mark}
          placeholder={auto}
          placeholderTextColor={colors.faint}
          maxFontSizeMultiplier={1}
          className="flex-1 p-0 font-sans font-extralight tracking-tighter text-chalk"
          // shortcut: a name past about 18 characters scrolls sideways; shrink it if people's names run long.
          style={{
            fontSize: 34,
            lineHeight: 42,
            height: 42,
            textAlignVertical: 'center',
          }}
        />
        <IconButton
          icon="edit"
          label={t('challenges:misc.editName')}
          color={focused ? colors.mark : colors.muted}
          onPress={() => field.current?.focus()}
          edge
        />
      </View>
      <View
        className="border-b"
        style={{
          borderColor: focused ? colors.mark : colors.edge,
          borderStyle: focused ? 'solid' : 'dashed',
        }}
      />
    </View>
  );
}
