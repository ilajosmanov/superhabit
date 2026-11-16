import { defineConfig } from 'drizzle-kit';

// `vp exec drizzle-kit generate` writes a migration for each schema change; commit them.
// `vp exec drizzle-kit migrate` applies them to the D1 in Cloudflare (load ../.env first; see README.md):
// production's, or staging's with CLOUDFLARE_ENV=staging, the variable wrangler reads too.
const DATABASES: Record<string, string> = {
  production: 'f860f868-cf0c-4ebf-8eba-7c1569c09d2c',
  staging: '0a7ded1c-0739-45b1-bacc-e73f7b073617',
};
const target = process.env.CLOUDFLARE_ENV ?? 'production';
const databaseId = DATABASES[target];
if (!databaseId) throw new Error(`No D1 for CLOUDFLARE_ENV=${target}`);

export default defineConfig({
  dialect: 'sqlite',
  driver: 'd1-http',
  schema: './src/db/schema.ts',
  out: './migrations',
  dbCredentials: {
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? '',
    databaseId,
    token: process.env.CLOUDFLARE_API_TOKEN ?? '',
  },
});
