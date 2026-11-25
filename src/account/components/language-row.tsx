import { useRouter } from 'expo-router';
import { t } from 'i18next';
import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { Radio } from '@/components/radio';
import { Screen } from '@/components/screen';
import { SettingsRow } from '@/components/settings';
import { LANGUAGE_NAMES } from '@/i18n/names';
import { LANGUAGES, type Language } from '@/i18n/resources';

const CHOICES: readonly (Language | null)[] = [null, ...LANGUAGES];

const nameOf = (choice: Language | null) =>
  choice === null ? t('account:profile.languagePhone') : LANGUAGE_NAMES[choice];

export function LanguageRow({ chosen }: { chosen: Language | null }) {
  const router = useRouter();
  return (
    <SettingsRow
      icon="language"
      label={t('account:profile.language')}
      value={nameOf(chosen)}
      trail="open"
      onPress={() => router.push('/profile/language')}
    />
  );
}

export function LanguageScreen({
  chosen,
  phone,
  onChoose,
}: {
  chosen: Language | null;
  phone: Language;
  onChoose: (choice: Language | null) => void;
}) {
  const colors = useColors();
  const pick = (choice: Language | null) => {
    if (choice === chosen) return;
    haptic('select');
    onChoose(choice);
  };
  return (
    <Screen title={t('account:profile.language')}>
      <View className="gap-2">
        <View accessibilityRole="radiogroup" className="overflow-hidden rounded-[20px] bg-surface">
          {CHOICES.map((choice, index) => (
            <View key={choice ?? 'phone'}>
              {index > 0 && <View className="ml-16 h-px bg-line" />}
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={nameOf(choice)}
                accessibilityState={{ checked: choice === chosen }}
                android_ripple={{ color: colors.line }}
                onPress={() => pick(choice)}
                className="min-h-15 flex-row items-center gap-4 px-4 py-2 ios:active:opacity-70"
              >
                <View className="size-8 items-center justify-center">
                  <Radio selected={choice === chosen} />
                </View>
                <View className="flex-1 gap-0.5">
                  <Text className="font-sans text-base text-chalk">{nameOf(choice)}</Text>
                  {choice === null && (
                    <Text className="font-sans text-[13px] text-muted">
                      {LANGUAGE_NAMES[phone]}
                    </Text>
                  )}
                </View>
              </Pressable>
            </View>
          ))}
        </View>
        <Text className="px-4 font-sans text-[13px] leading-snug text-muted">
          {t('account:profile.languageNote')}
        </Text>
      </View>
    </Screen>
  );
}
