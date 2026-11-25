import type { AndroidSymbol } from 'expo-symbols';
import { Linking, Text, View } from 'react-native';
import { t } from 'i18next';

import { SERVER_URL } from '@/account/server';
import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';

export const sharingFacts = (): readonly { icon: AndroidSymbol; title: string; text: string }[] => [
  {
    icon: 'scatter_plot',
    title: t('account:facts.shareTitle'),
    text: t('account:facts.shareText'),
  },
  {
    icon: 'videocam_off',
    title: t('account:facts.neverTitle'),
    text: t('account:facts.neverText'),
  },
  {
    icon: 'toggle_off',
    title: t('account:facts.stopTitle'),
    text: t('account:facts.stopText'),
  },
];

export const adsChoice = () => ({
  label: t('account:facts.adsLabel'),
  note: t('account:facts.adsNote'),
});

export const openPrivacyPolicy = () => void Linking.openURL(`${SERVER_URL}/privacy`);

export function SharingFact({
  icon,
  color: given,
  title,
  text,
}: {
  icon: AndroidSymbol;
  color?: string;
  title: string;
  text: string;
}) {
  const colors = useColors();
  const color = given ?? colors.muted;
  return (
    <View accessible className="flex-row items-start gap-4">
      <View className="pt-0.5">
        <Icon name={icon} color={color} />
      </View>
      <View className="flex-1 gap-1">
        <Text className="font-sans text-lg text-chalk">{title}</Text>
        <Text className="font-sans text-base leading-snug text-muted">{text}</Text>
      </View>
    </View>
  );
}
