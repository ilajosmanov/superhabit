import { createActor, waitFor } from 'xstate';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { adsOnWhereNotAsked, setAds } from './ads';
import { askConsent } from './ask-consent';
import { hearAnswer, setSharing, tellWithdrawal } from './consent';
import {
  ADS_POLICY_VERSION,
  adsAnswered,
  adsGiven,
  forgetAccount,
  forgetAds,
  markSignedOut,
  withdrawalQueued,
} from './store';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { transact } from '@/storage/changes';
import { answerNow, consentsGiven, POLICY_VERSION, sharing } from '@/storage/consent';
import { account, LOCAL, writeAccount } from '@/storage/account';
import { settings } from '@/storage/schema';

const fake = vi.hoisted(() => ({ fetch: vi.fn(), reachable: vi.fn(() => true), adsAsked: false }));
const INSTALL = {
  installId: 'install-1',
  referrer: 'utm_source=apps.facebook.com',
  installedAt: 1_700_000_000_000,
};
vi.mock('./install-facts', () => ({
  get adsAsked() {
    return fake.adsAsked;
  },
  installFacts: async () => INSTALL,
}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('./auth-client', () => ({ authClient: { $fetch: fake.fetch } }));
vi.mock('./anonymous', () => ({ becomeAnonymous: async () => {} }));
vi.mock('expo-file-system', () => ({ Directory: class {}, Paths: {} }));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isInternetReachable: fake.reachable() }),
}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

function server(consents: { kind: string; policyVersion: string }[] = [], asksAds = true) {
  fake.fetch.mockImplementation(async (url: string) =>
    url.endsWith('/me')
      ? { data: { consents, asksAds }, error: null }
      : { data: null, error: null },
  );
}
const sent = () => fake.fetch.mock.calls.filter(([, init]) => init?.method);
const done = (actor: ReturnType<typeof createActor<typeof askConsent>>) =>
  waitFor(actor, (s) => s.status === 'done');

async function asked() {
  const actor = createActor(askConsent).start();
  await waitFor(actor, (s) => s.matches('asking'));
  return actor;
}

describe('the consent sheet', () => {
  beforeEach(async () => {
    await migrateDatabase();
    db().delete(settings).run();
    transact((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.fetch.mockReset();
    fake.reachable.mockReturnValue(true);
    fake.adsAsked = false;
  });

  it('Save with Train the coach on gives it on the server and keeps it here', async () => {
    server();
    const actor = await asked();
    actor.send({ type: 'toggle', kind: 'traces', on: true });
    actor.send({ type: 'save' });
    await done(actor);
    expect(sent()).toEqual([
      [
        expect.stringMatching(/\/consent$/),
        expect.objectContaining({
          method: 'PUT',
          body: { kind: 'traces', policyVersion: POLICY_VERSION, granted: true },
        }),
      ],
    ]);
    expect(consentsGiven()).toEqual([`traces@${POLICY_VERSION}`]);
  });

  it.each(['save', 'dismiss'] as const)(
    '%s with both off keeps a no here and withdraws the yes the account may have from another phone',
    async (type) => {
      server();
      const actor = await asked();
      actor.send({ type });
      await done(actor);
      expect(sharing()).toEqual({ traces: false, policyVersion: POLICY_VERSION });
      await vi.waitFor(() => expect(sent().map(([, init]) => init.body.granted)).toEqual([false]));
    },
  );

  it('a no given while nobody is on the server waits, and goes to the account you sign in to', async () => {
    transact((tx) => writeAccount(tx, LOCAL));
    server();
    const actor = await asked();
    actor.send({ type: 'save' });
    await done(actor);
    await tellWithdrawal();
    expect(fake.fetch).not.toHaveBeenCalled();

    transact((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    await tellWithdrawal();
    expect(sent().map(([, init]) => init.body.granted)).toEqual([false]);
  });

  it("after a pull, the account's yes from another phone is kept here, unless a no of this phone's waits", async () => {
    server([{ kind: 'traces', policyVersion: POLICY_VERSION }]);
    await hearAnswer();
    expect(answerNow()).toBe(true);

    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    await setSharing(false);
    server([{ kind: 'traces', policyVersion: POLICY_VERSION }]);
    await hearAnswer();
    expect(answerNow()).toBe(false);

    await tellWithdrawal();
    await setSharing(true);
    server();
    await hearAnswer();
    expect(answerNow()).toBe(false);
  });

  it('swiped away while a yes is on its way is a no: the yes the server takes is withdrawn there', async () => {
    let answer = () => {};
    fake.fetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = () => resolve({ data: null, error: null }))),
    );
    server();
    const actor = await asked();
    actor.send({ type: 'toggle', kind: 'traces', on: true });
    actor.send({ type: 'save' });
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    actor.send({ type: 'dismiss' });
    expect(actor.getSnapshot().status).toBe('done');
    answer();
    await vi.waitFor(() =>
      expect(sharing()).toEqual({ traces: false, policyVersion: POLICY_VERSION }),
    );
    await vi.waitFor(() =>
      expect(sent().map(([, init]) => init.body.granted)).toEqual([true, false]),
    );
  });

  it('on Android, swiped away while the yes to training is on its way, the ads yes never reaches the server', async () => {
    fake.adsAsked = true;
    let answer = () => {};
    fake.fetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = () => resolve({ data: null, error: null }))),
    );
    server();
    const actor = await asked();
    actor.send({ type: 'toggle', kind: 'traces', on: true });
    actor.send({ type: 'toggle', kind: 'ads', on: true });
    actor.send({ type: 'save' });
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    actor.send({ type: 'dismiss' });
    expect(actor.getSnapshot().status).toBe('done');
    answer();
    await vi.waitFor(() =>
      expect(sent().map(([, init]) => init.body.granted)).toEqual([true, false]),
    );
    await tellWithdrawal();
    expect(sent().map(([, init]) => [init.body.kind, init.body.granted])).toEqual([
      ['traces', true],
      ['traces', false],
    ]);
    expect(adsGiven()).toBe(false);
  });

  it("isn't asked offline, where a no would be the only answer: nothing is kept, so the next workout asks", async () => {
    fake.reachable.mockReturnValue(false);
    await done(createActor(askConsent).start());
    expect(sharing()).toBeNull();
  });

  it('offline, Save says so and asks again; swiped away then, nothing is answered', async () => {
    server();
    const actor = await asked();
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    fake.reachable.mockReturnValue(false);
    actor.send({ type: 'toggle', kind: 'traces', on: true });
    actor.send({ type: 'save' });
    await waitFor(actor, (s) => s.matches('asking') && s.context.error !== null);
    expect(actor.getSnapshot().context.error).toBe('offline');
    actor.send({ type: 'dismiss' });
    await done(actor);
    expect(sharing()).toBeNull();
  });

  it('a session the server ended says so, and saving a no still works without it', async () => {
    server();
    const actor = await asked();
    fake.fetch.mockResolvedValue({ data: null, error: { status: 401, message: 'Unauthorized' } });
    actor.send({ type: 'toggle', kind: 'traces', on: true });
    actor.send({ type: 'save' });
    await waitFor(actor, (s) => s.matches('asking') && s.context.error !== null);
    expect(actor.getSnapshot().context.error).toBe('signedOut');
    expect(account()).toMatchObject({ id: 'ann', signedOut: true });

    actor.send({ type: 'toggle', kind: 'traces', on: false });
    actor.send({ type: 'save' });
    await done(actor);
    expect(sharing()?.traces).toBe(false);
  });

  it('on Android, Save with both on gives each on the server, the ads one with the install facts', async () => {
    fake.adsAsked = true;
    server();
    const actor = await asked();
    actor.send({ type: 'toggle', kind: 'traces', on: true });
    actor.send({ type: 'toggle', kind: 'ads', on: true });
    actor.send({ type: 'save' });
    await done(actor);
    expect(sent().map(([, init]) => init.body)).toEqual([
      { kind: 'traces', policyVersion: POLICY_VERSION, granted: true },
      { kind: 'ads', policyVersion: ADS_POLICY_VERSION, granted: true, install: INSTALL },
    ]);
    expect(answerNow()).toBe(true);
    expect(adsGiven()).toBe(true);
  });

  it('on Android, Turn on both gives each on the server, the ads one with the install facts', async () => {
    fake.adsAsked = true;
    server();
    const actor = await asked();
    actor.send({ type: 'acceptAll' });
    expect(actor.getSnapshot().context).toMatchObject({ traces: true, ads: true });
    await done(actor);
    expect(sent().map(([, init]) => init.body)).toEqual([
      { kind: 'traces', policyVersion: POLICY_VERSION, granted: true },
      { kind: 'ads', policyVersion: ADS_POLICY_VERSION, granted: true, install: INSTALL },
    ]);
  });

  it("on Android, dismissing declines both, but only the training no goes to the server: this phone never gave ads, so another phone's yes stands", async () => {
    fake.adsAsked = true;
    server();
    const actor = await asked();
    actor.send({ type: 'toggle', kind: 'ads', on: true });
    actor.send({ type: 'dismiss' });
    await done(actor);
    await vi.waitFor(() => expect(adsGiven()).toBe(false));
    await tellWithdrawal();
    expect(sent().map(([, init]) => [init.body.kind, init.body.granted])).toEqual([
      ['traces', false],
    ]);
  });

  it('where the server says not to ask, Meta goes on with the install facts and the sheet asks only about training', async () => {
    fake.adsAsked = true;
    server([], false);
    await adsOnWhereNotAsked();
    expect(sent().map(([, init]) => init.body)).toEqual([
      { kind: 'ads', policyVersion: ADS_POLICY_VERSION, granted: true, install: INSTALL },
    ]);
    expect(adsGiven()).toBe(true);

    fake.fetch.mockClear();
    const actor = await asked();
    expect(actor.getSnapshot().context.asksAds).toBe(false);
    actor.send({ type: 'dismiss' });
    await done(actor);
    await vi.waitFor(() => expect(answerNow()).toBe(false));
    await tellWithdrawal();
    expect(sent().map(([, init]) => init.body.kind)).toEqual(['traces']);
    expect(adsGiven()).toBe(true);
  });

  it('a no given while the answer from the server is on its way wins over Meta on by default', async () => {
    fake.adsAsked = true;
    const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
    fake.fetch.mockImplementation(async (url: string) => {
      if (!url.endsWith('/me')) return { data: null, error: null };
      await answered;
      return { data: { consents: [], asksAds: false }, error: null };
    });
    const defaulting = adsOnWhereNotAsked();
    await setAds(false);
    answer();
    await defaulting;
    expect(sent().map(([, init]) => init.body.granted)).not.toContain(true);
    expect(adsGiven()).toBe(false);
  });

  it('a no to Meta outlives Delete my data and starting over, so the default never turns it back on', async () => {
    fake.adsAsked = true;
    server([], false);
    await setAds(false);
    await forgetAccount();
    expect(adsAnswered()).toBe(true);
    transact((tx) => forgetAds(tx));
    expect(adsAnswered()).toBe(true);
    transact((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.fetch.mockClear();
    await adsOnWhereNotAsked();
    expect(sent()).toEqual([]);
  });

  it('where the server says to ask, nothing goes to Meta until the sheet is answered', async () => {
    fake.adsAsked = true;
    server([], true);
    await adsOnWhereNotAsked();
    expect(sent()).toEqual([]);
    expect(adsGiven()).toBe(false);
    expect((await asked()).getSnapshot().context.asksAds).toBe(true);
  });

  it('Meta turned off where it was on by default stays off', async () => {
    fake.adsAsked = true;
    server([], false);
    await adsOnWhereNotAsked();
    await setAds(false);
    fake.fetch.mockClear();
    await adsOnWhereNotAsked();
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(adsGiven()).toBe(false);
  });

  it('turning ads off while offline keeps the no here at once and tells the server once it can', async () => {
    server();
    await setAds(true);
    expect(adsGiven()).toBe(true);
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    await setAds(false);
    expect(adsGiven()).toBe(false);
    server();
    fake.fetch.mockClear();
    await tellWithdrawal();
    expect(sent().map(([, init]) => init.body)).toEqual([
      { kind: 'ads', policyVersion: ADS_POLICY_VERSION, granted: false },
    ]);
  });

  it('signed out while the training no is on its way, the ads no waits for the next session instead of going with a new one', async () => {
    server();
    await setAds(true);
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    await setSharing(false);
    await setAds(false);
    let answer = () => {};
    server();
    fake.fetch.mockClear();
    fake.fetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = () => resolve({ data: null, error: null }))),
    );
    const withdrawing = tellWithdrawal();
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    markSignedOut();
    answer();
    await withdrawing;
    expect(sent().map(([, init]) => [init.body.kind, init.body.granted])).toEqual([
      ['traces', false],
    ]);
    expect(withdrawalQueued('ads')).toBe(true);
  });
});
