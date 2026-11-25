import { t } from 'i18next';
import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { Radio } from '@/components/radio';
import { Sheet, type SheetHandle } from '@/components/sheet';
import type { ThemeChoice } from '@/storage/theme-choice';

const CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];

export function ThemeSheet({
  open,
  chosen,
  onDismiss,
  onChoose,
}: {
  open: boolean;
  chosen: ThemeChoice;
  onDismiss: () => void;
  onChoose: (choice: ThemeChoice) => void;
}) {
  const colors = useColors();
  const sheet = useRef<SheetHandle>(null);
  const pick = async (choice: ThemeChoice) => {
    if (choice !== chosen) haptic('select');
    await sheet.current?.hide();
    if (choice !== chosen) onChoose(choice);
    onDismiss();
  };
  return (
    <Sheet ref={sheet} open={open} onDismiss={onDismiss}>
      <View className="gap-2">
        <Text
          accessibilityRole="header"
          className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
        >
          {t('account:profile.theme')}
        </Text>
        <View accessibilityRole="radiogroup">
          {CHOICES.map((choice) => (
            <Pressable
              key={choice}
              accessibilityRole="radio"
              accessibilityLabel={t(`account:profile.themes.${choice}`)}
              accessibilityState={{ checked: choice === chosen }}
              android_ripple={{ color: colors.line }}
              onPress={() => void pick(choice)}
              className="h-14 flex-row items-center gap-3.5 ios:active:opacity-70"
            >
              <Radio selected={choice === chosen} />
              <Text className="font-sans text-lg tracking-tight text-chalk">
                {t(`account:profile.themes.${choice}`)}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text className="font-sans text-sm text-muted">
          {chosen === 'system' ? t('account:profile.themeSystem') : t('account:profile.themeFixed')}
        </Text>
      </View>
    </Sheet>
  );
}
