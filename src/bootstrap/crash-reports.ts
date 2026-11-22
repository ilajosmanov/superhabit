import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

const production = Constants.expoConfig?.extra?.production === true;

Sentry.init({
  dsn: production
    ? 'https://a9131fa96f29096fc81d308c80b95127@o4512415530876928.ingest.us.sentry.io/4512415546933248'
    : undefined,
  enabled: production,
  sendDefaultPii: false,
  // shortcut: every trace is kept, lower it when spans near the plan's monthly quota
  tracesSampleRate: 1,
  enableLogs: true,
  enableAutoConsoleLogs: false,
  // shortcut: replays only around an error, as the plan includes 50 a month; sample sessions when replays are paid for
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1,
  attachScreenshot: true,
  screenshot: { maskAllText: false, maskAllImages: false },
  attachViewHierarchy: true,
  integrations: [
    Sentry.expoRouterIntegration(),
    Sentry.breadcrumbsIntegration({ console: false }),
    Sentry.mobileReplayIntegration({
      maskAllText: false,
      maskAllImages: false,
      maskAllVectors: false,
    }),
  ],
});
