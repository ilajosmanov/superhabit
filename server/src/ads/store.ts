import * as Sentry from '@sentry/cloudflare';
import { z } from 'zod';

import type { Bindings } from '../env';

export const installFacts = z.object({
  installId: z.uuid(),
  referrer: z.string().max(2048).nullable(),
  installedAt: z.number().int().positive(),
  appVersion: z.string().max(64),
  osVersion: z.string().max(64),
  model: z.string().max(128),
  locale: z.string().max(35),
  timezone: z
    .string()
    .max(64)
    .refine((timeZone) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone });
        return true;
      } catch {
        return false;
      }
    }),
  screen: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    density: z.number().positive(),
  }),
});

export type InstallFacts = z.infer<typeof installFacts>;

export type Sender = { ip: string | undefined; userAgent: string | undefined };

const PACKAGE = 'app.reprepgo';
const OLDEST_MS = 7 * 24 * 60 * 60_000;

const zoneAbbreviation = (timeZone: string, at: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'short' })
    .formatToParts(at)
    .find((part) => part.type === 'timeZoneName')?.value ?? '';

const installEvent = (install: InstallFacts, sender: Sender) => ({
  event_name: 'MobileAppInstall',
  event_time: Math.floor(install.installedAt / 1000),
  event_id: `install-${install.installId}`,
  action_source: 'app',
  user_data: {
    anon_id: install.installId,
    client_ip_address: sender.ip,
    client_user_agent: sender.userAgent,
  },
  app_data: {
    advertiser_tracking_enabled: 1,
    application_tracking_enabled: 1,
    extinfo: [
      'a2',
      PACKAGE,
      install.appVersion,
      install.appVersion,
      install.osVersion,
      install.model,
      install.locale.replace('-', '_'),
      zoneAbbreviation(install.timezone, install.installedAt),
      '',
      String(install.screen.width),
      String(install.screen.height),
      String(install.screen.density),
      '',
      '',
      '',
      install.timezone,
    ],
    install_referrer: install.referrer ?? undefined,
    installer_package: 'com.android.vending',
  },
});

export async function tellMetaInstall(env: Bindings, install: InstallFacts, sender: Sender) {
  if (!env.META_CAPI_TOKEN || Date.now() - install.installedAt > OLDEST_MS) return;
  try {
    const response = await fetch(`https://graph.facebook.com/v23.0/${env.META_DATASET_ID}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        data: [installEvent(install, sender)],
        access_token: env.META_CAPI_TOKEN,
        test_event_code: env.META_TEST_EVENT_CODE,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`Meta answered ${response.status}: ${await response.text()}`);
  } catch (error) {
    Sentry.captureException(error);
  }
}
