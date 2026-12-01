import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import { testLab } from 'reprepgo-test-lab';

import { account } from '@/storage/account';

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
  // shortcut: every session is replayed while users are few, lower it before sessions outgrow the plan's replay quota
  replaysSessionSampleRate: 1,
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

Sentry.setTag('robot', testLab);
Sentry.setAttribute('robot', testLab);

Sentry.getClient()?.on('beforeSendFeedback', (feedback) => {
  const kept = account();
  if (!kept || kept.anonymous) return;
  feedback.contexts.feedback.name = kept.name;
  feedback.contexts.feedback.contact_email = kept.email;
});
