import * as Sentry from '@sentry/cloudflare';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';

import { accountRoutes, deletePageRoutes, privacyRoutes } from './account/routes';
import { arenaPageRoutes, arenaReadRoutes, arenaRoutes } from './arenas/routes';
import { settleArenas } from './arenas/store';
import { deleteExpiredAnonymous, purgeDeleted } from './account/store';
import { authRoutes } from './auth/routes';
import { coachRoutes } from './coach/routes';
import { CoachJob as Job } from './coach/workflow';
import { consentRoutes } from './consents/routes';
import { open, type Db } from './db/db';
import type { Bindings, Route } from './env';
import { retiredLeagueRoutes } from './leagues/retired';
import { nicknameRoutes } from './nicknames/routes';
import { syncRoutes } from './sync/routes';
import { accountsAtBudget } from './sync/store';
import { traceRoutes } from './traces/routes';
import { accountsAtQuota, allSharedBytes, sweepTraces } from './traces/store';
import { videoRoutes } from './videos/routes';
import { sweepVideos } from './videos/store';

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
  .route('/', videoRoutes)
  .route('/', coachRoutes)
  .route('/', nicknameRoutes)
  .route('/', arenaReadRoutes)
  .route('/', arenaRoutes)
  .route('/', arenaPageRoutes)
  .route('/', retiredLeagueRoutes)
  .onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    Sentry.captureException(error);
    return c.text('Internal Server Error', 500);
  });

const GB = 1024 ** 3;

const watchStorage = async (env: Bindings, db: Db) => {
  const [{ meta }, traceBytes, syncAccounts, traceAccounts] = await Promise.all([
    env.DB.prepare('select 1').run(),
    allSharedBytes(db),
    accountsAtBudget(db),
    accountsAtQuota(db),
  ]);
  const databaseBytes = meta.size_after;
  if (databaseBytes > 8 * GB || traceBytes > 50 * GB) {
    Sentry.captureMessage('storage near its limit', {
      level: 'warning',
      extra: { databaseBytes, traceBytes },
    });
  }
  if (syncAccounts + traceAccounts > 0) {
    Sentry.captureMessage('accounts at a daily budget', {
      level: 'warning',
      extra: { syncAccounts, traceAccounts },
    });
  }
};

const scheduled = async (
  controller: ScheduledController,
  env: Bindings,
  _ctx: Pick<ExecutionContext, 'waitUntil'>,
) => {
  const db = open(env);
  const due = controller.scheduledTime;
  const midnight = new Date(due).getUTCHours() === 0;
  const runs = await Promise.allSettled([
    settleArenas(db, due).finally(() => (midnight ? purgeDeleted(db) : undefined)),
    deleteExpiredAnonymous(db, due),
    sweepVideos(env, db),
    sweepTraces(db, env.TRACES),
    watchStorage(env, db),
  ]);
  const failed = runs.flatMap((run) => (run.status === 'rejected' ? [run.reason] : []));
  if (failed.length > 0) throw new AggregateError(failed, 'hourly Cron');
};

const sentry = (env: Bindings) => ({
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
});

export const CoachJob = Sentry.instrumentWorkflowWithSentry(sentry, Job);
export type CoachJob = Job;

export default Sentry.withSentry(sentry, {
  fetch: app.fetch,
  scheduled,
} satisfies ExportedHandler<Bindings>);
