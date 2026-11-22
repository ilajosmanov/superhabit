import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { createActor, waitFor } from 'xstate';

import {
  actors,
  customer,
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
import { paywall } from './paywall';
import { askStoreAgain } from './purchases';
import { accountSnapshot, forgetAccount, isPaid, keepAccount, pro, sessionNow } from './store';
import { LOCAL } from '@/storage/account';

describe('store purchases and paywall results', () => {
  const completions: { request: 'BUY' | 'RESTORE'; listenerFirst: boolean }[] = [
    { request: 'BUY', listenerFirst: true },
    { request: 'BUY', listenerFirst: false },
    { request: 'RESTORE', listenerFirst: true },
    { request: 'RESTORE', listenerFirst: false },
  ];
  it.each(completions)(
    '$request completes when the listener is first: $listenerFirst',
    async ({ request, listenerFirst }) => {
      startPurchases();
      const screen = await openPaywall();
      const info = subscribed();
      const call = request === 'BUY' ? store.purchasePackage : store.restorePurchases;
      call.mockImplementationOnce(async () => {
        if (listenerFirst) push(info);
        else setImmediate(() => push(info));
        return request === 'BUY' ? { customerInfo: info } : info;
      });
      screen.send({ type: request });
      await waitFor(screen, (s) => s.matches('done') || s.matches('ready'));
      await settled();
      expect(screen.getSnapshot().matches('done')).toBe(true);
      expect(isPaid()).toBe(true);
    },
  );

  it('a yearly trial uses store prices and enables paid readers and the shared snapshot immediately', async () => {
    startPurchases();
    const snapshot = createActor(accountSnapshot).start();
    actors.push(snapshot);
    const screen = await openPaywall();
    expect(screen.getSnapshot().context).toMatchObject({
      picked: 'yearly',
      plans: [
        { id: 'monthly', price: '£6.99', perMonth: null, trialDays: null },
        { id: 'yearly', price: '£34.99', perMonth: '£2.92', trialDays: 7 },
      ],
    });
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    expect(isPaid()).toBe(true);
    expect(pro()).toEqual({
      plan: 'yearly',
      trial: true,
      until: '2026-12-01T12:00:00Z',
      renews: true,
      manage: 'https://play.google.com/store/account/subscriptions',
    });
    expect(snapshot.getSnapshot().context.value).toMatchObject({
      paid: true,
      pro: { trial: true },
    });
  });

  it('a monthly subscriber buying yearly replaces the monthly plan; a first purchase replaces nothing', async () => {
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    expect(store.purchasePackage).toHaveBeenLastCalledWith(store.annual, null, null);

    store.customers.set(store.user, subscribed('short', false));
    const again = await openPaywall();
    again.send({ type: 'BUY' });
    await waitFor(again, (s) => s.matches('done'));
    expect(store.purchasePackage).toHaveBeenLastCalledWith(store.annual, null, {
      oldProductIdentifier: 'fitness',
      replacementMode: 'CHARGE_FULL_PRICE',
    });
  });

  it('cancelling the store sheet returns ready without an error or paid access', async () => {
    store.purchasePackage.mockRejectedValueOnce({ userCancelled: true });
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('ready'));
    expect(screen.getSnapshot().context.problem).toBeNull();
    expect(isPaid()).toBe(false);
  });

  it('a guaranteed pre-payment rejection is declined and retry buys the selected monthly plan', async () => {
    store.purchasePackage.mockRejectedValueOnce({ code: '3' });
    const screen = await openPaywall();
    screen.send({ type: 'PICK', plan: 'monthly' });
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('ready'));
    expect(screen.getSnapshot().context.problem).toBe('declined');
    expect(isPaid()).toBe(false);
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    expect(pro()).toMatchObject({ plan: 'monthly', trial: false });
  });

  it('an uncertain payment failure never promises nothing was charged', async () => {
    store.purchasePackage.mockRejectedValueOnce({ code: '2' });
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('ready'));
    expect(screen.getSnapshot().context.problem).toBe('store');
    expect(isPaid()).toBe(false);
  });

  it('a pending payment can unlock Pro later through the listener', async () => {
    startPurchases();
    store.purchasePackage.mockRejectedValueOnce({ code: '20' });
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('ready'));
    expect(screen.getSnapshot().context.problem).toBe('pending');
    expect(isPaid()).toBe(false);
    push(subscribed());
    expect(isPaid()).toBe(true);
  });

  it('a successful purchase without the entitlement is unconfirmed and grants no access', async () => {
    store.purchasePackage.mockResolvedValueOnce({ customerInfo: store.free });
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('ready') || s.matches('done'));
    expect(screen.getSnapshot().matches('ready')).toBe(true);
    expect(screen.getSnapshot().context.problem).toBe('unconfirmed');
    expect(isPaid()).toBe(false);
  });

  it('Retry after an offline offering reloads the plans and allows a purchase', async () => {
    store.getOfferings.mockRejectedValueOnce({ code: '10' });
    const screen = await openPaywall();
    expect(screen.getSnapshot().context.problem).toBe('offline');
    screen.send({ type: 'RETRY' });
    await waitFor(screen, (s) => s.matches('ready'));
    expect(screen.getSnapshot().context.problem).toBeNull();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    expect(isPaid()).toBe(true);
  });

  it('Restore works after a store offering failure without needing plans, including lifetime access', async () => {
    store.getOfferings.mockRejectedValueOnce({ code: '2' });
    const screen = await openPaywall();
    expect(screen.getSnapshot().context.problem).toBe('store');
    store.restorePurchases.mockRejectedValueOnce({ code: '2' });
    screen.send({ type: 'RESTORE' });
    await waitFor(screen, (s) => s.matches('problem'));
    expect(screen.getSnapshot().context.problem).toBe('store');
    store.restorePurchases.mockResolvedValueOnce(lifetime);
    screen.send({ type: 'RESTORE' });
    await waitFor(screen, (s) => s.matches('done'));
    expect(pro()).toEqual({ plan: null, trial: false, until: null, renews: false, manage: null });
    expect(store.getOfferings).toHaveBeenCalledTimes(1);
  });

  it('an empty restore stays open and an active restore finishes', async () => {
    const screen = await openPaywall();
    screen.send({ type: 'RESTORE' });
    await waitFor(screen, (s) => s.matches('ready'));
    expect(screen.getSnapshot().context.problem).toBe('nothing to restore');
    store.restorePurchases.mockResolvedValueOnce(subscribed('short', false));
    screen.send({ type: 'RESTORE' });
    await waitFor(screen, (s) => s.matches('done'));
    expect(pro()).toMatchObject({ plan: 'monthly' });
  });

  it('a slow offering load from a closed paywall cannot revoke a later purchase', async () => {
    startPurchases();
    await openPaywall();
    store.getOfferings.mockClear();
    let finish = (_value: unknown) => {};
    store.getOfferings.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const closed = createActor(paywall, { input: { from: 'profile' } }).start();
    actors.push(closed);
    await vi.waitFor(() => expect(store.getOfferings).toHaveBeenCalledTimes(1));
    closed.stop();
    const screen = await openPaywall();
    screen.send({ type: 'BUY' });
    await waitFor(screen, (s) => s.matches('done'));
    finish(offers());
    await settled();
    expect(isPaid()).toBe(true);
    expect(pro()?.trial).toBe(true);
  });

  it.each([false, true])(
    'clearing the account mid-purchase ignores its result without claiming a declined payment (rejected: %s)',
    async (rejected) => {
      keepAccount({ id: 'ann', name: 'Ann', image: null });
      const lifecycle = startPurchases();
      const screen = await openPaywall();
      let finish = (_value: unknown) => {};
      store.purchasePackage.mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            finish = rejected ? reject : resolve;
          }),
      );
      screen.send({ type: 'BUY' });
      await vi.waitFor(() => expect(store.purchasePackage).toHaveBeenCalled());
      lifecycle.stop();
      await forgetAccount();
      finish(rejected ? { code: '3' } : { customerInfo: subscribed() });
      await waitFor(screen, (s) => s.matches('ready'));
      expect(isPaid()).toBe(false);
      expect(screen.getSnapshot().context.problem).toBeNull();
    },
  );

  const requests: ('BUY' | 'RESTORE')[] = ['BUY', 'RESTORE'];
  it.each(requests)(
    'an old %s response cannot overwrite a newer listener entitlement',
    async (request) => {
      startPurchases();
      const screen = await openPaywall();
      let finish = (_value: unknown) => {};
      const call = request === 'BUY' ? store.purchasePackage : store.restorePurchases;
      call.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      screen.send({ type: request });
      await vi.waitFor(() => expect(call).toHaveBeenCalled());
      push(subscribed());
      finish(request === 'BUY' ? { customerInfo: store.free } : store.free);
      await waitFor(screen, (s) => s.matches('done'));
      expect(isPaid()).toBe(true);
      expect(screen.getSnapshot().context.problem).toBeNull();
    },
  );

  it.each(requests)('a %s result from a stopped paywall cannot update the row', async (request) => {
    const screen = await openPaywall();
    let finish = (_value: unknown) => {};
    const call = request === 'BUY' ? store.purchasePackage : store.restorePurchases;
    call.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    screen.send({ type: request });
    await vi.waitFor(() => expect(call).toHaveBeenCalled());
    screen.stop();
    finish(request === 'BUY' ? { customerInfo: subscribed() } : subscribed());
    await settled();
    expect(isPaid()).toBe(false);
  });
});

describe('the end of a paid period', () => {
  afterEach(() => vi.useRealTimers());

  const freezeAt = (iso: string) =>
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: Date.parse(iso) });

  function cachedSdk(cached: Info) {
    let fresh = false;
    store.invalidateCustomerInfoCache.mockImplementation(async () => {
      fresh = true;
    });
    store.getCustomerInfo.mockImplementation(async () => {
      if (!fresh) return cached;
      push(customer());
      return customer();
    });
  }

  async function monthlyEndingAtNoon() {
    freezeAt('2026-12-01T11:55:00Z');
    const monthly = subscribed('short', false);
    store.customers.set(store.user, monthly);
    cachedSdk(monthly);
    startPurchases();
    await vi.waitFor(() => expect(isPaid()).toBe(true));
    return monthly;
  }

  it('renews in place, then drops Pro once a cancelled plan ends, with the app open and no push', async () => {
    await monthlyEndingAtNoon();
    const renewed = subscribed('short', false);
    const entitlement = renewed.entitlements.active.reprepgo_pro;
    if (entitlement)
      Object.assign(entitlement, { expirationDate: '2026-12-01T12:05:00Z', willRenew: false });
    store.customers.set(store.user, renewed);
    await vi.advanceTimersByTimeAsync(5.5 * 60_000);
    expect(store.invalidateCustomerInfoCache).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pro()).toMatchObject({ until: '2026-12-01T12:05:00Z', renews: false });

    cachedSdk(renewed);
    store.customers.set(store.user, store.free);
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect(isPaid()).toBe(false);
  });

  it("the server's no asks the store once, afresh: an ended plan drops, a renewal Play hasn't reported stays", async () => {
    const monthly = await monthlyEndingAtNoon();
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 1_000);
    let fresh = false;
    store.invalidateCustomerInfoCache.mockImplementation(async () => {
      fresh = true;
    });
    store.getCustomerInfo.mockImplementation(async () => (fresh ? customer() : monthly));
    const session = sessionNow();

    store.customers.set(store.user, {
      ...monthly,
      entitlements: { active: {}, all: monthly.entitlements.all },
    });
    await askStoreAgain(session);
    expect(isPaid()).toBe(true);

    store.customers.set(store.user, store.free);
    store.invalidateCustomerInfoCache.mockClear();
    await Promise.all([askStoreAgain(session), askStoreAgain(session), askStoreAgain('another')]);
    expect(store.invalidateCustomerInfoCache).toHaveBeenCalledTimes(1);
    expect(isPaid()).toBe(false);
  });

  it("a refusal heard under another session asks nothing, and doesn't swallow this session's", async () => {
    await monthlyEndingAtNoon();
    store.customers.set(store.user, store.free);
    await askStoreAgain('an earlier session');
    expect(store.invalidateCustomerInfoCache).not.toHaveBeenCalled();
    expect(isPaid()).toBe(true);

    await Promise.all([askStoreAgain('an earlier session'), askStoreAgain(sessionNow())]);
    expect(store.invalidateCustomerInfoCache).toHaveBeenCalledTimes(1);
    expect(isPaid()).toBe(false);
  });

  it('a renewal Play reports late keeps Pro through an hour of checks, then shows Free', async () => {
    const monthly = await monthlyEndingAtNoon();
    store.customers.set(store.user, {
      ...monthly,
      entitlements: { active: {}, all: monthly.entitlements.all },
    });
    await vi.advanceTimersByTimeAsync(40 * 60_000);
    expect(isPaid()).toBe(true);
    await vi.advanceTimersByTimeAsync(40 * 60_000);
    expect(isPaid()).toBe(false);
  });

  it('a check at the end of a period waits for a monthly-to-yearly switch in flight', async () => {
    await monthlyEndingAtNoon();
    const screen = await openPaywall();
    let finish = (_value: unknown) => {};
    store.purchasePackage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    screen.send({ type: 'BUY' });
    await vi.waitFor(() => expect(store.purchasePackage).toHaveBeenCalled());
    store.customers.set(store.user, store.free);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(isPaid()).toBe(true);

    const yearly = subscribed('long', false);
    const entitlement = yearly.entitlements.active.reprepgo_pro;
    if (entitlement) entitlement.expirationDate = '2027-12-01T12:10:00Z';
    store.customers.set(store.user, yearly);
    finish({ customerInfo: yearly });
    await waitFor(screen, (s) => s.matches('done') || s.matches('ready'));
    expect(screen.getSnapshot().matches('done')).toBe(true);
    expect(pro()).toMatchObject({ plan: 'yearly' });
  });

  it('a check that failed offline still ends the renewal grace on time', async () => {
    const monthly = await monthlyEndingAtNoon();
    const ended = { ...monthly, entitlements: { active: {}, all: monthly.entitlements.all } };
    store.getCustomerInfo.mockRejectedValue({ code: '10' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    store.customers.set(store.user, ended);
    cachedSdk(ended);
    push(ended);
    expect(isPaid()).toBe(true);
    await vi.advanceTimersByTimeAsync(70 * 60_000);
    expect(isPaid()).toBe(false);
  });

  it('offline at the end of a period, other settings writes do not ask the store again', async () => {
    await monthlyEndingAtNoon();
    store.getCustomerInfo.mockRejectedValue({ code: '10' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    const asked = store.getCustomerInfo.mock.calls.length;
    keepAccount({ ...LOCAL, name: 'Phone' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.getCustomerInfo).toHaveBeenCalledTimes(asked);
    expect(isPaid()).toBe(true);
  });

  it('a yearly plan asks the store once, at its end, not when the timer ceiling overflows', async () => {
    freezeAt('2025-12-01T12:00:00Z');
    store.customers.set(store.user, subscribed('long', false));
    startPurchases();
    await vi.waitFor(() => expect(isPaid()).toBe(true));
    const startup = store.getCustomerInfo.mock.calls.length;
    await vi.advanceTimersByTimeAsync(364 * 24 * 60 * 60_000);
    expect(store.getCustomerInfo).toHaveBeenCalledTimes(startup);
    store.customers.set(store.user, store.free);
    await vi.advanceTimersByTimeAsync(2 * 24 * 60 * 60_000);
    expect(store.getCustomerInfo).toHaveBeenCalledTimes(startup + 1);
    expect(isPaid()).toBe(false);
  });
});
