import * as Sentry from '@sentry/cloudflare';
import { Hono } from 'hono';

import { accountRoutes, deletePageRoutes, privacyRoutes } from './account/routes';
import { deleteExpiredAnonymous, purgeDeleted } from './account/store';
import { authRoutes } from './auth/routes';
import { consentRoutes } from './consents/routes';
import { open } from './db/db';
import type { Bindings, Route } from './env';
import { leagueRoutes } from './leagues/routes';
import { closeWeek, placeTrainers, weekOf } from './leagues/store';
import { addDays } from './leagues/points';
import { syncRoutes } from './sync/routes';
import { traceRoutes } from './traces/routes';
import { sweepTraces } from './traces/store';

const app = new Hono<Route>()
  .get('/health', async (c) => {
    await c.env.DB.prepare('select 1').first();
    return c.json({ ok: true });
  })
  .route('/', authRoutes)
  .route('/', accountRoutes)
  .route('/', deletePageRoutes)
  .route('/', privacyRoutes)
  .route('/', consentRoutes)
  .route('/', syncRoutes)
  .route('/', traceRoutes)
  .route('/', leagueRoutes)
  .onError((error, c) => {
    Sentry.captureException(error);
    return c.text('Internal Server Error', 500);
  });

const scheduled = async (
  controller: ScheduledController,
  env: Bindings,
  _ctx: Pick<ExecutionContext, 'waitUntil'>,
) => {
  const db = open(env);
  const due = controller.scheduledTime;
  const week = weekOf(due);
  const leagues = async () => {
    await closeWeek(db, addDays(week, -7));
    await placeTrainers(db, week);
  };
  const daily =
    new Date(due).getUTCHours() === 0 ? [sweepTraces(db, env.TRACES), purgeDeleted(db)] : [];
  const runs = await Promise.allSettled([leagues(), deleteExpiredAnonymous(db, due), ...daily]);
  const failed = runs.flatMap((run) => (run.status === 'rejected' ? [run.reason] : []));
  if (failed.length > 0) throw new AggregateError(failed, 'hourly Cron');
};

export default Sentry.withSentry(
  (env) => ({
    dsn: env.SENTRY_DSN,
    release: env.CF_VERSION_METADATA.id,
    tracesSampleRate: 0.1,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    integrations: [Sentry.cronTriggersIntegration({ monitorSlug: () => 'hourly' })],
  }),
  { fetch: app.fetch, scheduled } satisfies ExportedHandler<Bindings>,
);
