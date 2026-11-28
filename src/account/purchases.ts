import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';
import Purchases, {
  PACKAGE_TYPE,
  PURCHASES_ERROR_CODE,
  STORE_REPLACEMENT_MODE,
  type CustomerInfo,
  type PurchasesPackage,
  type PurchasesStoreProduct,
} from 'react-native-purchases';
import { testLab } from 'reprepgo-test-lab';
import { createActor, fromCallback, fromPromise } from 'xstate';

import { adsGiven, isPaid, keepPro, pro, sessionNow, type Plan, type Pro } from './store';
import { account, LOCAL_ID } from '@/storage/account';
import { live } from '@/storage/changes';
import { installId } from '@/storage/install';
import { oneAtATime } from '@/lib/one-at-a-time';
import { warn } from '@/lib/log';

const extra = Constants.expoConfig?.extra;
const key: unknown = extra?.revenueCat;
const apiKey = typeof key === 'string' ? key.trim() : '';
export const purchasesOn =
  apiKey.length > 5 &&
  Platform.OS === 'android' &&
  !testLab &&
  (extra?.production === true
    ? apiKey.startsWith('goog_')
    : typeof __DEV__ !== 'undefined' && __DEV__ && apiKey.startsWith('test_'));

const ENTITLEMENT = 'reprepgo_pro';

export type PurchaseProblem =
  | 'offline'
  | 'store'
  | 'declined'
  | 'pending'
  | 'unconfirmed'
  | 'unavailable'
  | 'nothing to restore';

const identityTurn = oneAtATime();
let sdkAccount: string | undefined;
let packages: PurchasesPackage[] | null = null;
let sequence = 0;
let applied: (ReturnType<typeof update> & { info: CustomerInfo }) | null = null;

const update = () => ({ sequence: ++sequence, session: sessionNow() });

const RENEWAL_GRACE_MS = 60 * 60_000;

function renewalDue(info: CustomerInfo, kept: Pro | null): boolean {
  return (
    kept?.until != null &&
    Date.now() < Date.parse(kept.until) + RENEWAL_GRACE_MS &&
    info.entitlements.all[ENTITLEMENT]?.willRenew === true
  );
}

function apply(info: CustomerInfo, started: ReturnType<typeof update>): void {
  if (started.session !== sessionNow() || started.sequence < (applied?.sequence ?? 0)) return;
  const kept = pro();
  const next = proFromCustomerInfo(info) ?? (renewalDue(info, kept) ? kept : null);
  keepPro(next);
  applied = { ...started, info };
}

async function askAfresh(stopped: () => boolean) {
  if (stopped() || sdkAccount !== account()?.id) return;
  const started = update();
  await Purchases.invalidateCustomerInfoCache();
  const info = await Purchases.getCustomerInfo();
  if (!stopped()) apply(info, started);
}

const askingAgain = new Map<string, Promise<void>>();

export function askStoreAgain(session: string): Promise<void> {
  if (!purchasesOn) return Promise.resolve();
  const asking =
    askingAgain.get(session) ??
    identityTurn(() => askAfresh(() => sessionNow() !== session)).finally(() =>
      askingAgain.delete(session),
    );
  askingAgain.set(session, asking);
  return asking;
}

async function configure() {
  if (!purchasesOn) throw new Error('Purchases need the store app');
  if (await Purchases.isConfigured()) return;
  const id = account()?.id;
  Purchases.configure({ apiKey, appUserID: id && id !== LOCAL_ID ? id : null });
}

const metaAnonId = () => (adsGiven() ? installId() : null);

async function syncIdentity(id: string): Promise<CustomerInfo> {
  const wasPaid = isPaid();
  if (wasPaid && id !== LOCAL_ID) sdkAccount = undefined;
  await configure();
  let info: CustomerInfo;
  if (id === LOCAL_ID) {
    if (await Purchases.isAnonymous()) {
      sdkAccount = id;
      info = await Purchases.getCustomerInfo();
    } else {
      info = await Purchases.logOut();
    }
  } else {
    if ((await Purchases.getAppUserID()) === id) {
      if (!wasPaid) sdkAccount = id;
      info = await Purchases.getCustomerInfo();
    } else {
      info = (await Purchases.logIn(id)).customerInfo;
    }
    if (wasPaid && account()?.id === id && !info.entitlements.active[ENTITLEMENT]?.isActive)
      info = (await Purchases.syncPurchasesForResult()).customerInfo;
  }
  sdkAccount = id;
  return info;
}

async function offeringPackages() {
  const current = (await Purchases.getOfferings()).current;
  packages = current?.availablePackages.filter((pack) => planId(pack) !== null) ?? [];
  return packages;
}

const planId = (pack: PurchasesPackage): Plan['id'] | null =>
  pack.packageType === PACKAGE_TYPE.ANNUAL
    ? 'yearly'
    : pack.packageType === PACKAGE_TYPE.MONTHLY
      ? 'monthly'
      : null;

function trialDays(product: PurchasesStoreProduct): number | null {
  const option =
    product.defaultOption ?? product.subscriptionOptions?.find((option) => option.freePhase);
  const phase = option?.freePhase;
  if (!phase) return null;
  const count = phase.billingPeriod.value * (phase.billingCycleCount ?? 1);
  if (phase.billingPeriod.unit === 'DAY') return count;
  if (phase.billingPeriod.unit === 'WEEK') return count * 7;
  return null;
}

function proFromCustomerInfo(info: CustomerInfo): Pro | null {
  const entitlement = info.entitlements.active[ENTITLEMENT];
  if (!entitlement?.isActive) return null;
  const productId = entitlement.productPlanIdentifier
    ? `${entitlement.productIdentifier}:${entitlement.productPlanIdentifier}`
    : entitlement.productIdentifier;
  const pack =
    packages?.find(({ product }) => product.identifier === productId) ??
    packages?.find(({ product }) => product.identifier === entitlement.productIdentifier);
  return {
    plan: pack ? planId(pack) : null,
    trial: entitlement.periodType === 'TRIAL',
    until: entitlement.expirationDate,
    renews: entitlement.willRenew,
    manage: info.managementURL,
  };
}

export function purchaseProblem(error: unknown, payment = false): PurchaseProblem {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  if (
    code === PURCHASES_ERROR_CODE.NETWORK_ERROR ||
    code === PURCHASES_ERROR_CODE.OFFLINE_CONNECTION_ERROR
  )
    return 'offline';
  if (!payment) return 'store';
  if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
  if (
    code === PURCHASES_ERROR_CODE.PURCHASE_NOT_ALLOWED_ERROR ||
    code === PURCHASES_ERROR_CODE.PURCHASE_INVALID_ERROR ||
    code === PURCHASES_ERROR_CODE.PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR ||
    code === PURCHASES_ERROR_CODE.TEST_STORE_SIMULATED_PURCHASE_ERROR
  )
    return 'declined';
  return 'store';
}

export function purchaseCancelled(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'userCancelled' in error &&
    error.userCancelled === true
  );
}

const keptId = live<string | null>((was, { tables }) =>
  tables.includes('settings') ? (account()?.id ?? null) : was,
);

const keptUntil = live<string | null>((was, { tables }) =>
  tables.includes('settings') ? (pro()?.until ?? null) : was,
);

const keptMetaAnonId = live<string | null>((was, { tables }) =>
  tables.includes('settings') ? metaAnonId() : was,
);

const SETTLE_MS = 60_000;
const LONGEST_MS = 2 ** 31 - 1;
const RENEWAL_WAIT_MS = 10 * 60_000;

export const keepPurchases = fromCallback(() => {
  if (!purchasesOn) return;
  let stopped = false;
  let listening = false;
  let wanted: string | undefined;
  const fail = (error: unknown) => {
    if (!stopped) warn('purchases', 'RevenueCat call failed', error);
  };
  const hear = (info: CustomerInfo) => {
    if (!stopped && sdkAccount === account()?.id) apply(info, update());
  };
  const follow = (id: string | null | undefined) => {
    if (!id || id === wanted) return;
    wanted = id;
    void identityTurn(async () => {
      if (stopped || account()?.id !== id) return;
      await configure();
      if (stopped) return;
      if (!listening) {
        Purchases.addCustomerInfoUpdateListener(hear);
        listening = true;
      }
      const started = update();
      const info = await syncIdentity(id);
      if (stopped || account()?.id !== id) return;
      const anonId = metaAnonId();
      if (anonId) void Purchases.setFBAnonymousID(anonId).catch(fail);
      void offeringPackages().then(() => {
        if (!stopped && applied) apply(applied.info, applied);
      }, fail);
      apply(info, started);
    }).catch((error: unknown) => {
      if (wanted === id) wanted = undefined;
      fail(error);
    });
  };
  const watcher = createActor(keptId);
  watcher.subscribe(({ context }) => {
    if (context.error) fail(new Error(context.error));
    else follow(context.value);
  });
  watcher.start();
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') follow(account()?.id);
  });
  let told: string | null | undefined;
  const ads = createActor(keptMetaAnonId);
  ads.subscribe(({ context }) => {
    if (context.value === told) return;
    const was = told;
    told = context.value;
    if (context.value === null && !was) return;
    void identityTurn(async () => {
      if (!stopped && sdkAccount !== undefined && sdkAccount === account()?.id)
        await Purchases.setFBAnonymousID(metaAnonId());
    }).catch(fail);
  });
  ads.start();

  let ends: ReturnType<typeof setTimeout> | undefined;
  let armed: string | null = null;
  const recheck = (until: string) =>
    void identityTurn(async () => {
      if (stopped || armed !== until) return;
      try {
        await askAfresh(() => stopped);
      } finally {
        const graceEnds = Date.parse(until) + RENEWAL_GRACE_MS + SETTLE_MS;
        if (!stopped && armed === until && pro()?.until === until && Date.now() < graceEnds)
          wake(until, Math.min(Date.now() + RENEWAL_WAIT_MS, graceEnds));
      }
    }).catch(fail);
  const wake = (until: string, at: number) => {
    clearTimeout(ends);
    ends = setTimeout(
      () => (Date.now() < at ? wake(until, at) : recheck(until)),
      Math.min(Math.max(at - Date.now(), 0), LONGEST_MS),
    );
  };
  const period = createActor(keptUntil);
  period.subscribe(({ context }) => {
    if (context.value === armed) return;
    armed = context.value;
    clearTimeout(ends);
    if (armed) wake(armed, Date.parse(armed) + SETTLE_MS);
  });
  period.start();

  return () => {
    stopped = true;
    clearTimeout(ends);
    foreground.remove();
    period.stop();
    ads.stop();
    watcher.stop();
    if (listening) Purchases.removeCustomerInfoUpdateListener(hear);
  };
});

export const loadPlans = fromPromise<Plan[]>(async () => {
  await identityTurn(configure);
  const available = await offeringPackages();
  if (
    !available.some((pack) => planId(pack) === 'yearly') ||
    !available.some((pack) => planId(pack) === 'monthly')
  )
    throw new Error('The current offering needs yearly and monthly packages');
  return available.flatMap((pack) => {
    const id = planId(pack);
    return id
      ? [
          {
            id,
            price: pack.product.priceString,
            perMonth: id === 'yearly' ? (pack.product.pricePerMonthString ?? null) : null,
            trialDays: trialDays(pack.product),
          },
        ]
      : [];
  });
});

export const buyPlan = fromPromise<boolean | null, Plan['id']>(({ input, signal }) =>
  storeResult(signal, async (held) => {
    const pack = packages?.find((pack) => planId(pack) === input);
    if (!pack) throw new Error('Load the offering before purchasing');
    const old = held.entitlements.active[ENTITLEMENT];
    const change =
      old?.store === 'PLAY_STORE' && old.productPlanIdentifier
        ? {
            oldProductIdentifier: old.productIdentifier,
            replacementMode: STORE_REPLACEMENT_MODE.CHARGE_FULL_PRICE,
          }
        : null;
    return (await Purchases.purchasePackage(pack, null, change)).customerInfo;
  }),
);

export const restorePro = fromPromise<boolean | null>(({ signal }) =>
  storeResult(signal, () => Purchases.restorePurchases()),
);

async function storeResult(
  signal: AbortSignal,
  request: (held: CustomerInfo) => Promise<CustomerInfo>,
): Promise<boolean | null> {
  const session = sessionNow();
  let result: { started: ReturnType<typeof update>; info: CustomerInfo } | null;
  try {
    result = await identityTurn(async () => {
      const held = await syncIdentity(account()?.id ?? LOCAL_ID);
      if (signal.aborted || sessionNow() !== session) return null;
      const started = update();
      return { started, info: await request(held) };
    });
  } catch (error) {
    if (signal.aborted || sessionNow() !== session) return null;
    throw error;
  }
  if (!result || signal.aborted || sessionNow() !== session) return null;
  const { started, info } = result;
  apply(info, started);
  const accepted = applied?.session === session ? applied.info : info;
  return accepted.entitlements.active[ENTITLEMENT]?.isActive === true;
}
