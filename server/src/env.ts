import type { Db } from './db/db';

export type Bindings = Env & {
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_SECRET: string;
  REVENUECAT_SECRET_KEY: string;
  OPENCODE_API_KEY: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  SENTRY_DSN?: string;
  META_CAPI_TOKEN?: string;
};

export type Route = { Bindings: Bindings };

export type SignedInRoute = Route & { Variables: { db: Db; userId: string; anonymous: boolean } };

export type ReaderRoute = Route & {
  Variables: { db: Db; reader: { userId: string; anonymous: boolean } | null };
};
