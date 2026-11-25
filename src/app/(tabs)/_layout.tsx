import { useSelector } from '@xstate/react';
import { NativeTabs } from 'expo-router/native-tabs';
import {
  unstable_getMaterialSymbolSourceAsync,
  type AndroidSymbol,
  type SFSymbol,
} from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Platform, type ImageSourcePropType } from 'react-native';
import { createActor, fromPromise } from 'xstate';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';

const label = { fontFamily: 'Geist', fontSize: 10 } as const;

const tap = () => haptic('key');

const items: {
  name: string;
  icon: AndroidSymbol;
  sf: { default: SFSymbol; selected: SFSymbol };
  label: 'home' | 'challenges' | 'league' | 'profile';
}[] = [
  { name: 'index', icon: 'home', sf: { default: 'house', selected: 'house.fill' }, label: 'home' },
  {
    name: 'challenges',
    icon: 'flag',
    sf: { default: 'flag', selected: 'flag.fill' },
    label: 'challenges',
  },
  {
    name: 'leaderboard',
    icon: 'leaderboard',
    sf: { default: 'chart.bar', selected: 'chart.bar.fill' },
    label: 'league',
  },
  {
    name: 'me',
    icon: 'person',
    sf: { default: 'person', selected: 'person.fill' },
    label: 'profile',
  },
];

const draw: (
  symbol: AndroidSymbol,
  size: number,
  color: string,
) => Promise<ImageSourcePropType | null> = unstable_getMaterialSymbolSourceAsync;

const drawn = createActor(
  fromPromise(() => Promise.all(items.map(({ icon }) => draw(icon, 24, 'white')))),
).start();

export default function TabsLayout() {
  const colors = useColors();
  const { t } = useTranslation();
  const icons = useSelector(drawn, ({ output }) => output);
  return (
    <NativeTabs
      backgroundColor={colors.ground}
      iconColor={{ default: colors.muted, selected: colors.chalk }}
      labelStyle={{
        default: { ...label, color: colors.muted },
        selected: {
          ...label,
          ...(Platform.OS === 'ios' ? {} : { fontWeight: '500' }),
          color: colors.chalk,
        },
      }}
      tintColor={colors.chalk}
      indicatorColor={colors.surface}
      rippleColor={colors.line}
      screenListeners={{ tabPress: tap }}
    >
      {items.map((item, key) => (
        <NativeTabs.Trigger key={key} name={item.name}>
          <NativeTabs.Trigger.Icon src={icons?.[key] ?? undefined} sf={item.sf} />
          <NativeTabs.Trigger.Label>{t(`tabs.${item.label}`)}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
