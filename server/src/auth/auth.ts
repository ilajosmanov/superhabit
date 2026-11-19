import { drizzleAdapter } from '@better-auth/drizzle-adapter/relations-v2';
import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { anonymous } from 'better-auth/plugins/anonymous';

import { mergeAccount } from '../account/store';

import type { Db } from '../db/db';
import * as schema from '../db/schema';
import type { Bindings } from '../env';

const DAY = 24 * 60 * 60;

export const createAuth = (env: Bindings, db: Db) => {
  if (!env.BETTER_AUTH_SECRET) throw new Error('BETTER_AUTH_SECRET is not set');
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: 'sqlite', schema }),
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        prompt: 'select_account',
      },
    },
    session: { expiresIn: 365 * DAY, updateAge: DAY },
    trustedOrigins: ['reprepgo://'],
    plugins: [
      expo(),
      anonymous({
        onLinkAccount: ({ anonymousUser, newUser }) =>
          mergeAccount(db, anonymousUser.user.id, newUser.user.id),
      }),
    ],
    advanced: { disableOriginCheck: false },
  });
};
