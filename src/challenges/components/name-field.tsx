import { useRef, useState } from 'react';
import { TextInput, View, type TextInputInstance } from 'react-native';

import { IconButton } from '@/components/icon-button';
import { useColors } from '@/components/colors';

/**
 * The challenge's name as the builder's title (design 25b): React Native's field (Compose's BasicTextField
 * takes only a family's regular face, not Geist 200), dashed until focused, then amber. `auto` is the name
 * it saves under until you type your own; null means you haven't.
 */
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
  // The text while you type: it may be empty, which saves under `auto`.
  const [typing, setTyping] = useState<string | null>(null);
  const focused = typing !== null;
  const field = useRef<TextInputInstance>(null);
  const shown = typing ?? name ?? auto;
  return (
    <View className="gap-1">
      <View className="flex-row items-center gap-3">
        <TextInput
          ref={field}
          accessibilityLabel="Challenge name"
          value={shown}
          onChangeText={(typed) => {
            // A pasted line break joins the line.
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
          // Emptied, the field saves under the automatic name, so it shows it.
          placeholder={auto}
          placeholderTextColor={colors.faint}
          // Sized in points, so a larger system font would overflow the line height.
          maxFontSizeMultiplier={1}
          className="flex-1 p-0 font-sans font-extralight tracking-tighter text-chalk"
          // One line of one size, pinned: empty, Android measures by the font's taller metrics and would grow.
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
          label="Edit name"
          color={focused ? colors.mark : colors.muted}
          onPress={() => field.current?.focus()}
          edge
        />
      </View>
      {/* Focus restyles through `style`: a changing class list remounts the view (react-native-css). */}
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
