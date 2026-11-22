import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { call, me, meta, settled, someone } from '../__fixtures__/worker';

const DAY_MS = 24 * 60 * 60_000;
const INSTALL_ID = '8f14e45f-ceea-4e7a-9e6b-1c2d3e4f5a6b';
const REFERRER = 'utm_source=apps.facebook.com&utm_campaign=fb4a';

const install = (installedAt: number, timezone = 'Europe/London') => ({
  installId: INSTALL_ID,
  referrer: REFERRER,
  installedAt,
  appVersion: '1.4.0',
  osVersion: '15',
  model: 'Pixel 9',
  locale: 'en-GB',
  timezone,
  screen: { width: 1080, height: 2424, density: 2.625 },
});

const consent = (cookie: string, body: object) =>
  call('/consent', {
    method: 'PUT',
    headers: {
      cookie,
      'content-type': 'application/json',
      'cf-connecting-ip': '203.0.113.7',
      'user-agent': 'okhttp/4.12.0',
    },
    body: JSON.stringify(body),
  });

const grant = (installedAt: number) => ({
  kind: 'ads',
  policyVersion: '2026-11-22',
  granted: true,
  install: install(installedAt),
});

const adsInForce = async (cookie: string) => {
  const you = await me(cookie);
  return typeof you === 'number'
    ? you
    : you.consents.filter((c) => 'kind' in c && c.kind === 'ads');
};

describe('ads consent', () => {
  beforeEach(() => {
    meta.sent = [];
    meta.answered = Promise.resolve();
  });
  afterEach(() => vi.useRealTimers());

  it('a grant tells Meta of the install once: the install id and Play referrer, nothing about workouts or the body', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-07-10T12:00:00Z') });
    const { cookie } = await someone();
    const installedAt = Date.parse('2026-07-08T12:00:00Z');
    expect((await consent(cookie, grant(installedAt))).status).toBe(204);
    await settled();
    expect(meta.sent).toEqual([
      {
        url: 'https://graph.facebook.com/v23.0/980700628054210/events',
        body: {
          access_token: 'meta-token',
          data: [
            {
              event_name: 'MobileAppInstall',
              event_time: Math.floor(installedAt / 1000),
              event_id: `install-${INSTALL_ID}`,
              action_source: 'app',
              user_data: {
                anon_id: INSTALL_ID,
                client_ip_address: '203.0.113.7',
                client_user_agent: 'okhttp/4.12.0',
              },
              app_data: {
                advertiser_tracking_enabled: 1,
                application_tracking_enabled: 1,
                extinfo: [
                  'a2',
                  'app.reprepgo',
                  '1.4.0',
                  '1.4.0',
                  '15',
                  'Pixel 9',
                  'en_GB',
                  'BST',
                  '',
                  '1080',
                  '2424',
                  '2.625',
                  '',
                  '',
                  '',
                  'Europe/London',
                ],
                install_referrer: REFERRER,
                installer_package: 'com.android.vending',
              },
            },
          ],
        },
      },
    ]);
    expect(await adsInForce(cookie)).toEqual([
      { kind: 'ads', policyVersion: '2026-11-22', grantedAt: expect.any(Number) },
    ]);
  });

  it('a withdrawal tells Meta nothing', async () => {
    const { cookie } = await someone();
    await consent(cookie, grant(Date.now() - DAY_MS));
    await settled();
    meta.sent = [];
    const withdrawal = { kind: 'ads', policyVersion: '2026-11-22', granted: false };
    expect((await consent(cookie, withdrawal)).status).toBe(204);
    await settled();
    expect(meta.sent).toEqual([]);
    expect(await adsInForce(cookie)).toEqual([]);
  });

  it('Save does not wait for Meta to answer', async () => {
    const { cookie } = await someone();
    let answer = () => {};
    meta.answered = new Promise((resolve) => (answer = resolve));
    expect((await consent(cookie, grant(Date.now() - DAY_MS))).status).toBe(204);
    expect(meta.sent).toHaveLength(1);
    answer();
    await settled();
  });

  it('an install older than 7 days, which Meta would refuse, is not sent', async () => {
    const { cookie } = await someone();
    expect((await consent(cookie, grant(Date.now() - 8 * DAY_MS))).status).toBe(204);
    await settled();
    expect(meta.sent).toEqual([]);
    expect(await adsInForce(cookie)).toHaveLength(1);
  });

  it('refuses an ads grant without the install', async () => {
    const { cookie } = await someone();
    const bare = { kind: 'ads', policyVersion: '2026-11-22', granted: true };
    expect((await consent(cookie, bare)).status).toBe(400);
    expect(meta.sent).toEqual([]);
  });

  it('refuses an ads grant whose time zone is not one', async () => {
    const { cookie } = await someone();
    const body = {
      ...grant(Date.now() - DAY_MS),
      install: install(Date.now() - DAY_MS, 'Mars/Olympus'),
    };
    expect((await consent(cookie, body)).status).toBe(400);
    await settled();
    expect(meta.sent).toEqual([]);
    expect(await adsInForce(cookie)).toEqual([]);
  });
});
