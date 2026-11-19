import { defineConfig } from 'drizzle-kit';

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
