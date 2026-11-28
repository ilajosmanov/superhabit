import { describe, expect, it, vi } from 'vite-plus/test';
import { createActor, waitFor } from 'xstate';

import {
  actors,
  customer,
  foreground,
  lifetime,
  offers,
  openPaywall,
  push,
  settled,
  startPurchases,
  store,
  subscribed,
  type Info,
} from '@/account/__fixtures__/purchases';
import {
  accountSnapshot,
  ADS_POLICY_VERSION,
  isPaid,
  keepAccount,
  keepGrant,
  keepPro,
  keepSignIn,
  markSignedOut,
  pro,
  keepWithdrawal,
  replaceAccount,
} from './store';
import { LOCAL } from '@/storage/account';
import { keepInstallId } from '@/storage/install';

describe('RevenueCat identity and listener updates', () => {
  it.each([
    { kept: LOCAL, sdk: '$RCAnonymousID:phone' },
    { kept: { id: 'ann', name: 'Ann', image: null }, sdk: 'ann' },
  ])(
    'a cold launch for $kept.id keeps a paid push received during the initial free read',
    async ({ kept, sdk }) => {
      vi.resetModules();
      const storage = await import('@/storage/__fixtures__/database');
      vi.doMock('@/storage/database', () => storage);
      await storage.migrateDatabase();
      const { keepAccount: keepColdAccount, isPaid: coldPaid } = await import('./store');
      keepColdAccount(kept);
      store.user = sdk;
      let finish = (_info: Info) => {};
      store.getCustomerInfo.mockImplementationOnce(
        () =>
          new Promise<Info>((resolve) => {
            finish = resolve;
          }),
      );
      store.getCustomerInfo.mockClear();
      const { keepPurchases: coldLaunch } = await import('./purchases');
      actors.push(createActor(coldLaunch).start());
      await vi.waitFor(() => expect(store.getCustomerInfo).toHaveBeenCalledTimes(1));
      expect(coldPaid()).toBe(false);
      push(subscribed());
      expect(coldPaid()).toBe(true);
      finish(store.free);
      await settled();
      expect(coldPaid()).toBe(true);
    },
  );

  it("this phone's yes puts its install id on the RevenueCat customer for Meta, through an account switch, and its no clears it; without a yes, another phone's id is left alone", async () => {
    keepInstallId(() => 'install-1');
    store.metaAnonIds.set('ann', 'install-2');
    keepAccount({ id: 'ann', name: 'Ann', image: null });
    startPurchases();
    await vi.waitFor(() => expect(store.user).toBe('ann'));
    await settled();
    expect(store.metaAnonIds.get('ann')).toBe('install-2');
    keepGrant('ads', ADS_POLICY_VERSION);
    await vi.waitFor(() => expect(store.metaAnonIds.get('ann')).toBe('install-1'));
    keepAccount({ id: 'bob', name: 'Bob', image: null });
    await vi.waitFor(() => expect(store.metaAnonIds.get('bob')).toBe('install-1'));
    keepWithdrawal('ads', ADS_POLICY_VERSION);
    await vi.waitFor(() => expect(store.metaAnonIds.get('bob')).toBeNull());
  });

  it('Ann keeps Pro while signed out, and replacing her account with Bob does not transfer it', async () => {
    keepAccount({ id: 'ann', name: 'Ann', image: null });
    const lifecycle = startPurchases();
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    markSignedOut();
    await settled();
    expect(isPaid()).toBe(true);
    expect(store.user).toBe('ann');
    expect(store.logOut).not.toHaveBeenCalled();
    lifecycle.stop();
    await replaceAccount({ id: 'bob', name: 'Bob', image: null });
    startPurchases();
    await vi.waitFor(() => expect(store.user).toBe('bob'));
    await settled();
    expect(isPaid()).toBe(false);
    expect(store.customers.get('ann')?.entitlements.active.reprepgo_pro?.isActive).toBe(true);
    expect(store.syncPurchasesForResult).not.toHaveBeenCalled();
  });

  it('an adoption transfer that failed offline is retried on the next start with the same SDK id', async () => {
    keepAccount({ id: 'server-anonymous', name: '', image: null, anonymous: true });
    const lifecycle = startPurchases();
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.logIn.mockImplementationOnce(async (id: string) => {
      store.user = id;
      push(store.free);
      return { customerInfo: store.free, created: true };
    });
    store.getCustomerInfo.mockImplementation(async () => {
      const info = customer();
      push(info);
      return info;
    });
    store.syncPurchasesForResult.mockImplementationOnce(async () => {
      push(store.free);
      return Promise.reject({ code: '10' });
    });
    await keepSignIn({ id: 'google-user', name: 'Ann', image: null });
    await vi.waitFor(() => expect(warning).toHaveBeenCalled());
    expect(store.user).toBe('google-user');
    expect(isPaid()).toBe(true);
    push(store.free);
    expect(isPaid()).toBe(true);
    lifecycle.stop();
    startPurchases();
    await vi.waitFor(() => expect(store.syncPurchasesForResult).toHaveBeenCalledTimes(2));
    await settled();
    expect(isPaid()).toBe(true);
    expect(store.customers.get('google-user')?.entitlements.active.reprepgo_pro?.isActive).toBe(
      true,
    );
    expect(store.configure.mock.calls).toEqual([
      [{ apiKey: 'test_public_sdk_key', appUserID: 'server-anonymous' }],
    ]);
    expect(store.logIn.mock.calls).toEqual([['google-user']]);
    push(subscribed('long', false));
    expect(pro()?.trial).toBe(false);
    expect(isPaid()).toBe(true);
  });

  it('an unpaid refresh on an already reconciled SDK id preserves Pro until receipt sync succeeds', async () => {
    keepAccount({ id: 'ann', name: 'Ann', image: null });
    const lifecycle = startPurchases();
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    lifecycle.stop();
    store.customers.set('ann', store.free);
    store.getCustomerInfo.mockImplementation(async () => {
      const info = customer();
      push(info);
      return info;
    });
    store.syncPurchasesForResult.mockRejectedValueOnce({ code: '10' });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const retrying = startPurchases();
    await vi.waitFor(() => expect(warning).toHaveBeenCalled());
    expect(isPaid()).toBe(true);
    retrying.stop();
    startPurchases();
    await vi.waitFor(() => expect(store.syncPurchasesForResult).toHaveBeenCalledTimes(2));
    await settled();
    expect(isPaid()).toBe(true);
    expect(store.customers.get('ann')?.entitlements.active.reprepgo_pro?.isActive).toBe(true);
  });

  it('a relaunch labels the subscription from cached offerings without opening the paywall', async () => {
    vi.resetModules();
    const fixture = await import('@/storage/__fixtures__/database');
    vi.doMock('@/storage/database', () => fixture);
    await fixture.migrateDatabase();
    store.customers.set(store.user, subscribed());
    const { keepPurchases: launch } = await import('./purchases');
    const { pro: kept } = await import('./store');
    const actor = createActor(launch).start();
    actors.push(actor);
    await vi.waitFor(() => expect(kept()?.plan).toBe('yearly'));
  });

  it('a slow optional offering cannot delay access or reapply an expired entitlement', async () => {
    store.customers.set(store.user, subscribed());
    let finish = (_offers: unknown) => {};
    store.getOfferings.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    startPurchases();
    await vi.waitFor(() => expect(isPaid()).toBe(true));
    push(store.free);
    expect(isPaid()).toBe(false);
    finish(offers());
    await settled();
    expect(isPaid()).toBe(false);
  });

  it('a purchase as a server anonymous user stays Pro after adoption by a Google user', async () => {
    keepAccount({ id: 'server-anonymous', name: '', image: null, anonymous: true });
    startPurchases();
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    await keepSignIn({ id: 'google-user', name: 'Ann', image: null });
    await vi.waitFor(() => expect(store.user).toBe('google-user'));
    await settled();
    expect(isPaid()).toBe(true);
    expect(store.customers.get('google-user')?.entitlements.active.reprepgo_pro?.isActive).toBe(
      true,
    );
    keepAccount(LOCAL);
    await vi.waitFor(() => expect(isPaid()).toBe(false));
    expect(store.customers.get(store.user)?.entitlements.active.reprepgo_pro).toBeUndefined();
  });

  it('local never logs in, and an unchanged kept id does not log in again', async () => {
    const lifecycle = startPurchases();
    await openPaywall();
    expect(store.logIn).not.toHaveBeenCalled();
    expect(store.logOut).not.toHaveBeenCalled();
    keepAccount({ id: 'server-anonymous', name: '', image: null, anonymous: true });
    await vi.waitFor(() => expect(store.user).toBe('server-anonymous'));
    keepAccount({ id: 'server-anonymous', name: 'Updated', image: null, anonymous: true });
    await openPaywall();
    expect(store.logIn.mock.calls).toEqual([['server-anonymous']]);
    keepAccount(LOCAL);
    await vi.waitFor(() => expect(store.logOut).toHaveBeenCalledTimes(1));
    lifecycle.stop();
    startPurchases();
    await openPaywall();
    expect(store.logOut).toHaveBeenCalledTimes(1);
  });

  it.each([
    { kept: { id: 'ann', name: 'Ann', image: null }, appUserID: 'ann', user: 'ann' },
    { kept: LOCAL, appUserID: null, user: '$RCAnonymousID:phone' },
  ])(
    'a fresh SDK starts as $user for $kept.id, so a signed-in update leaves no anonymous customer behind',
    async ({ kept, appUserID, user }) => {
      keepAccount(kept);
      startPurchases();
      await openPaywall();
      expect(store.configure.mock.calls).toEqual([[{ apiKey: 'test_public_sdk_key', appUserID }]]);
      expect(store.logIn).not.toHaveBeenCalled();
      expect(store.user).toBe(user);
    },
  );

  it('an offline launch grants an unknown lifetime entitlement even if offering labels fail', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.customers.set(store.user, lifetime);
    store.getOfferings.mockRejectedValue({ code: '10' });
    startPurchases();
    await vi.waitFor(() => expect(isPaid()).toBe(true));
    expect(pro()).toEqual({ plan: null, trial: false, until: null, renews: false, manage: null });
    await settled();
    expect(isPaid()).toBe(true);
    expect(warning).toHaveBeenCalledWith(
      '[purchases] RevenueCat call failed: object: {"code":"10"}',
    );
  });

  it('a paid sign-in whose launch check failed offline checks again back in the foreground', async () => {
    const ann = { id: 'ann', name: 'Ann', image: null };
    store.user = 'ann';
    keepAccount(ann);
    keepPro({
      plan: 'monthly',
      trial: false,
      until: '2026-12-01T12:00:00Z',
      renews: false,
      manage: null,
    });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.getCustomerInfo.mockRejectedValueOnce({ code: '10' });
    startPurchases();
    await vi.waitFor(() => expect(warning).toHaveBeenCalled());
    push(store.free);
    expect(isPaid()).toBe(true);
    foreground();
    await vi.waitFor(() => expect(isPaid()).toBe(false));
  });

  it('expiry pushed by the SDK removes paid access; stopped listeners do nothing', async () => {
    const lifecycle = startPurchases();
    await openPaywall();
    push(subscribed());
    expect(isPaid()).toBe(true);
    push(store.free);
    expect(isPaid()).toBe(false);
    lifecycle.stop();
    push(subscribed());
    expect(isPaid()).toBe(false);
  });

  it('repeated identical customer info does not write settings or notify the shared snapshot', async () => {
    startPurchases();
    await openPaywall();
    const snapshot = createActor(accountSnapshot).start();
    actors.push(snapshot);
    push(subscribed());
    const was = snapshot.getSnapshot().context.value;
    const changed = vi.fn();
    snapshot.subscribe(changed);
    push(subscribed());
    expect(snapshot.getSnapshot().context.value).toBe(was);
    expect(changed).not.toHaveBeenCalled();
    push(store.free);
    const free = snapshot.getSnapshot().context.value;
    changed.mockClear();
    push(store.free);
    expect(snapshot.getSnapshot().context.value).toBe(free);
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('build keys', () => {
  it('a dev release never uses a Test Store key', async () => {
    vi.resetModules();
    vi.stubGlobal('__DEV__', false);
    const { purchasesOn } = await import('./purchases');
    expect(purchasesOn).toBe(false);
  });
  it('a production Google key enables purchases in a release build', async () => {
    vi.resetModules();
    vi.stubGlobal('__DEV__', false);
    store.extra.production = true;
    store.extra.revenueCat = 'goog_public_sdk_key';
    const { purchasesOn } = await import('./purchases');
    expect(purchasesOn).toBe(true);
  });
  it("Play's pre-launch robots never reach RevenueCat", async () => {
    vi.resetModules();
    vi.stubGlobal('__DEV__', false);
    vi.doMock('reprepgo-test-lab', () => ({ testLab: true }));
    store.extra.production = true;
    store.extra.revenueCat = 'goog_public_sdk_key';
    try {
      const { purchasesOn } = await import('./purchases');
      expect(purchasesOn).toBe(false);
    } finally {
      vi.doUnmock('reprepgo-test-lab');
    }
  });
});
