import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

Sentry.init({
  dsn: 'https://a9131fa96f29096fc81d308c80b95127@o4512415530876928.ingest.us.sentry.io/4512415546933248',
  enabled: Constants.expoConfig?.extra?.production === true,
  sendDefaultPii: false,
  tracesSampleRate: 0.1,
  integrations: [Sentry.expoRouterIntegration(), Sentry.breadcrumbsIntegration({ console: false })],
});
