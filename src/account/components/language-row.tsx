import { t } from 'i18next';
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { Sheet, type SheetHandle } from '@/components/sheet';
import { LANGUAGE_NAMES } from '@/i18n/names';
import { LANGUAGES, type Language } from '@/i18n/resources';

import { Radio } from '@/components/radio';

const CHOICES: readonly (Language | null)[] = [null, ...LANGUAGES];

const nameOf = (choice: Language | null) =>
  choice === null ? t('account:profile.languagePhone') : LANGUAGE_NAMES[choice];

export function LanguageRow({
  chosen,
  onChoose,
}: {
  chosen: Language | null;
  onChoose: (choice: Language | null) => void;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const sheet = useRef<SheetHandle>(null);
  const pick = async (choice: Language | null) => {
    if (choice !== chosen) haptic('select');
    await sheet.current?.hide();
    setOpen(false);
    if (choice !== chosen) onChoose(choice);
  };
  return (
    <View className="-mb-8 border-t border-line">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('account:profile.languageLabel', { language: nameOf(chosen) })}
        android_ripple={{ color: colors.line }}
        onPress={() => setOpen(true)}
        className="gap-1 py-4 ios:active:opacity-70"
      >
        <Text className="font-sans text-base text-chalk">{t('account:profile.language')}</Text>
        <Text className="font-sans text-sm text-muted">{nameOf(chosen)}</Text>
      </Pressable>
      <Sheet ref={sheet} open={open} onDismiss={() => setOpen(false)}>
        <View className="gap-2">
          <Text
            accessibilityRole="header"
            className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
          >
            {t('account:profile.language')}
          </Text>
          <View accessibilityRole="radiogroup">
            {CHOICES.map((choice) => (
              <Pressable
                key={choice ?? 'phone'}
                accessibilityRole="radio"
                accessibilityLabel={nameOf(choice)}
                accessibilityState={{ checked: choice === chosen }}
                android_ripple={{ color: colors.line }}
                onPress={() => void pick(choice)}
                className="h-14 flex-row items-center gap-3.5 ios:active:opacity-70"
              >
                <Radio selected={choice === chosen} />
                <Text className="font-sans text-lg tracking-tight text-chalk">
                  {nameOf(choice)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Sheet>
    </View>
  );
}
