import type { AndroidSymbol } from 'expo-symbols';
import { Linking, Text, View } from 'react-native';

import { SERVER_URL } from '@/account/server';
import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';

/** What sharing means: the consent sheet's points, and Profile's switch when it turns sharing on. */
export const SHARING_FACTS = [
  {
    icon: 'scatter_plot',
    title: 'What you share',
    text: 'The points the camera tracks on your body, rep by rep. Workouts already on this phone count too, unless you said Not now.',
  },
  {
    icon: 'videocam_off',
    title: 'What stays here',
    text: 'Videos and photos of you. They never leave this phone.',
  },
  {
    icon: 'toggle_off',
    title: 'Yours to stop',
    text: "Turn it off in your profile. What you've shared is deleted as soon as this phone is online.",
  },
] as const satisfies readonly { icon: AndroidSymbol; title: string; text: string }[];

/** Opens our privacy policy in the browser: from the consent sheet and Profile. */
export const openPrivacyPolicy = () => void Linking.openURL(`${SERVER_URL}/privacy`);

/** One of `SHARING_FACTS`: its icon, title and text. */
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
