import type { AndroidSymbol } from 'expo-symbols';
import { Linking, Text, View } from 'react-native';

import { SERVER_URL } from '@/account/server';
import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';

export const SHARING_FACTS = [
  {
    icon: 'scatter_plot',
    title: 'What you share',
    text: 'The points the camera tracks on your body, rep by rep. Workouts already on this phone count too, unless you said Not now.',
  },
  {
    icon: 'videocam_off',
    title: 'What it never uses',
    text: 'Videos and photos of you. Backing up videos is a separate choice on Pro.',
  },
  {
    icon: 'toggle_off',
    title: 'Yours to stop',
    text: "Turn it off in your profile. What you've shared is deleted as soon as this phone is online.",
  },
] as const satisfies readonly { icon: AndroidSymbol; title: string; text: string }[];

export const ADS_CHOICE = {
  label: 'Help us find people like you',
  note: 'Tell Meta, which runs Facebook and Instagram, that you installed RepRepGo and if you subscribe, so we can see which ads work. No workouts, no body data.',
};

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
