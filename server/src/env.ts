import type { Db } from './db/db';

/** What the Worker is given: `wrangler.jsonc`'s bindings and vars, and the secrets set with `wrangler secret put`. */
export type Bindings = Env & {
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_SECRET: string;
  /** A RevenueCat API v2 secret key with `customer_information:customers:read`: `isPro` asks with it. */
  REVENUECAT_SECRET_KEY: string;
  SENTRY_DSN?: string;
};

/** A route's Hono environment. */
export type Route = { Bindings: Bindings };

/** Behind `signedIn`: the database, the signed-in user's id, and whether that user is anonymous. */
export type SignedInRoute = Route & { Variables: { db: Db; userId: string; anonymous: boolean } };
