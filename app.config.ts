import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const production = process.env.APP_VARIANT === 'production';
  const base = {
    ...config,
    slug: 'reprepgo',
    name: 'RepRepGo',
    extra: { ...config.extra, metaAppId: process.env.META_APP_ID || config.extra?.metaAppId || '' },
  };
  if (production) {
    return {
      ...base,
      extra: { ...base.extra, production, revenueCat: 'goog_GjXQflBjFITFdYthfqxqoxRbUyl' },
    };
  }
  return {
    ...base,
    name: 'RepRepGo Dev',
    icon: './assets/images/dev/icon.png',
    ios: {
      ...base.ios,
      bundleIdentifier: 'app.reprepgo.dev',
      icon: './assets/images/dev/icon.png',
    },
    android: {
      ...base.android,
      package: 'app.reprepgo.dev',
      adaptiveIcon: {
        ...base.android?.adaptiveIcon,
        foregroundImage: './assets/images/dev/android-icon-foreground.png',
      },
    },
    extra: { ...base.extra, production, revenueCat: 'test_pWsJNmsHxkKtnpUdrOPRTohPrBE' },
  };
};
