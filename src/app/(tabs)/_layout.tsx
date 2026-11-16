import { useSelector } from '@xstate/react';
import { NativeTabs } from 'expo-router/native-tabs';
import {
  unstable_getMaterialSymbolSourceAsync,
  type AndroidSymbol,
  type SFSymbol,
} from 'expo-symbols';
import { Platform, type ImageSourcePropType } from 'react-native';
import { createActor, fromPromise } from 'xstate';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';

// iOS at the system's tab label size: its glass bar sizes each tab to its label, and 12 crowded the capsule.
const label = { fontFamily: 'Geist', fontSize: 10 } as const;

// Neither platform's tab bar plays a haptic of its own.
const tap = () => haptic('key');

// `sf` is iOS's: the outline, filled when its tab is selected, as the system's own tab bars do.
const items: {
  name: string;
  icon: AndroidSymbol;
  sf: { default: SFSymbol; selected: SFSymbol };
  label: string;
}[] = [
  { name: 'index', icon: 'home', sf: { default: 'house', selected: 'house.fill' }, label: 'Home' },
  {
    name: 'challenges',
    icon: 'flag',
    sf: { default: 'flag', selected: 'flag.fill' },
    label: 'Challenges',
  },
  {
    name: 'leaderboard',
    icon: 'leaderboard',
    sf: { default: 'chart.bar', selected: 'chart.bar.fill' },
    label: 'League',
  },
  {
    name: 'me',
    icon: 'person',
    sf: { default: 'person', selected: 'person.fill' },
    label: 'Profile',
  },
];

// iOS's is a no-op that takes the name alone (it has `sf`); this type fits both platforms' declarations.
const draw: (
  symbol: AndroidSymbol,
  size: number,
  color: string,
) => Promise<ImageSourcePropType | null> = unstable_getMaterialSymbolSourceAsync;

// Android's tab icons are images drawn from the icon font. Drawn once here, at load: the bar's own `md`
// draws them after its first frame, which left it bare for ~0.5 s after the splash on a cold start (S25,
// release build).
const drawn = createActor(
  fromPromise(() => Promise.all(items.map(({ icon }) => draw(icon, 24, 'white')))),
).start();

/** The platform's own bottom tab bar (Material on Android, iOS's on iPhone), in the gym-floor palette. */
export default function TabsLayout() {
  const colors = useColors();
  const icons = useSelector(drawn, ({ output }) => output);
  return (
    <NativeTabs
      backgroundColor={colors.ground}
      iconColor={{ default: colors.muted, selected: colors.chalk }}
      labelStyle={{
        default: { ...label, color: colors.muted },
        // iOS keeps the weight: its glass bar sizes each tab to its label, so a bolder selected label widened
        // its tab (and its pill) further; iOS's own bars mark the selected tab by colour alone.
        selected: {
          ...label,
          ...(Platform.OS === 'ios' ? {} : { fontWeight: '500' }),
          color: colors.chalk,
        },
      }}
      // iOS tints the selected icon and label with this.
      tintColor={colors.chalk}
      indicatorColor={colors.surface}
      rippleColor={colors.line}
      screenListeners={{ tabPress: tap }}
    >
      {items.map((item, key) => (
        <NativeTabs.Trigger key={key} name={item.name}>
          <NativeTabs.Trigger.Icon src={icons?.[key] ?? undefined} sf={item.sf} />
          <NativeTabs.Trigger.Label>{item.label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
