import { useRouter } from 'expo-router';
import { t } from 'i18next';
import { Text, View } from 'react-native';

import { ChoiceList } from '@/components/choice-list';
import { haptic } from '@/components/haptics';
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
  const pick = (choice: Language | null) => {
    if (choice === chosen) return;
    haptic('select');
    onChoose(choice);
  };
  return (
    <Screen title={t('account:profile.language')}>
      <View className="gap-2">
        <View className="overflow-hidden rounded-[20px] bg-surface px-2 py-1">
          <ChoiceList
            lines={CHOICES.map((choice) => ({
              key: choice ?? 'phone',
              name: nameOf(choice),
              note: choice === null ? LANGUAGE_NAMES[phone] : null,
              selected: choice === chosen,
              onPress: () => pick(choice),
            }))}
          />
        </View>
        <Text className="px-4 font-sans text-[13px] leading-snug text-muted">
          {t('account:profile.languageNote')}
        </Text>
      </View>
    </Screen>
  );
}
