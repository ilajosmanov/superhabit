import * as Application from 'expo-application';
import { Dimensions, Platform } from 'react-native';
import { testLab } from 'reprepgo-test-lab';

import { installId } from '@/storage/install';
import { warn } from '@/lib/log';

export const adsAsked = Platform.OS === 'android' && !testLab;

export async function installFacts() {
  const id = installId();
  if (!id) throw new Error('No install id yet');
  if (Platform.OS !== 'android') throw new Error('Ads measurement is Android only');
  const [referrer, installed] = await Promise.all([
    Application.getInstallReferrerAsync().catch((error: unknown) => {
      warn('ads', 'no install referrer', error);
      return null;
    }),
    Application.getInstallationTimeAsync(),
  ]);
  const screen = Dimensions.get('screen');
  const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return {
    installId: id,
    referrer,
    installedAt: installed.getTime(),
    appVersion: Application.nativeApplicationVersion ?? 'unknown',
    osVersion: Platform.constants.Release,
    model: Platform.constants.Model,
    locale,
    timezone: timeZone,
    screen: {
      width: Math.round(screen.width * screen.scale),
      height: Math.round(screen.height * screen.scale),
      density: screen.scale,
    },
  };
}
