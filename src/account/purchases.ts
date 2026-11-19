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
import { createActor, fromCallback, fromPromise } from 'xstate';

import { isPaid, keepPro, pro, sessionNow, type Plan, type Pro } from './store';
import { account, LOCAL_ID } from '@/storage/account';
import { live } from '@/storage/changes';
import { oneAtATime } from '@/lib/one-at-a-time';

const extra = Constants.expoConfig?.extra;
const key: unknown = extra?.revenueCat;
const apiKey = typeof key === 'string' ? key.trim() : '';
/** Public SDK keys only. A Test Store key must never reach configure in a release build. */
export const purchasesOn =
  apiKey.length > 5 &&
  Platform.OS === 'android' &&
  (extra?.production === true
    ? apiKey.startsWith('goog_')
    : typeof __DEV__ !== 'undefined' && __DEV__ && apiKey.startsWith('test_'));

/** The entitlement's identifier in RevenueCat (Product catalog › Entitlements). */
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

/** Play can report a renewal late: for this long after `until`, a plan still marked renewing stays Pro. */
const RENEWAL_GRACE_MS = 60 * 60_000;

/** Ended, but neither cancelled nor failing payment (those clear `willRenew`), and within the grace. */
function renewalDue(info: CustomerInfo, kept: Pro | null): boolean {
  return (
    kept?.until != null &&
    Date.now() < Date.parse(kept.until) + RENEWAL_GRACE_MS &&
    info.entitlements.all[ENTITLEMENT]?.willRenew === true
  );
}

/** Every SDK source shares this ordering, including reads that finish after a newer push. */
function apply(info: CustomerInfo, started: ReturnType<typeof update>): void {
  if (started.session !== sessionNow() || started.sequence < (applied?.sequence ?? 0)) return;
  const kept = pro();
  const next = proFromCustomerInfo(info) ?? (renewalDue(info, kept) ? kept : null);
  keepPro(next);
  applied = { ...started, info };
}

async function configure() {
  if (!purchasesOn) throw new Error('Purchases need the store app');
  if (!(await Purchases.isConfigured())) Purchases.configure({ apiKey });
}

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
    // Adoption keeps this phone's entitlement (sign-out never gets here); clearing or replacing the
    // account removes it.
    // Check even when the SDK ID matches, so an offline transfer can finish on the next job.
    if (wasPaid && account()?.id === id && !info.entitlements.active[ENTITLEMENT]?.isActive)
      info = (await Purchases.syncPurchasesForResult()).customerInfo;
  }
  // A pending transfer must keep its phone entitlement, even if the SDK emits unpaid info.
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
  // purchasePackage uses the default Google option; don't advertise another option's trial.
  const option =
    product.defaultOption ?? product.subscriptionOptions?.find((option) => option.freePhase);
  const phase = option?.freePhase;
  if (!phase) return null;
  const count = phase.billingPeriod.value * (phase.billingCycleCount ?? 1);
  if (phase.billingPeriod.unit === 'DAY') return count;
  if (phase.billingPeriod.unit === 'WEEK') return count * 7;
  return null;
}

/** Access comes from the entitlement alone; loaded packages can only add a plan label. */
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
  // Only pre-payment rejections can promise that nothing was charged.
  if (
    code === PURCHASES_ERROR_CODE.PURCHASE_NOT_ALLOWED_ERROR ||
    code === PURCHASES_ERROR_CODE.PURCHASE_INVALID_ERROR ||
    code === PURCHASES_ERROR_CODE.PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR ||
    // The Test Store's "Test failed purchase", standing in for a rejected payment in dev builds.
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

/** Play reports a renewal shortly after the old period ends; asking at the second would read it as expired. */
const SETTLE_MS = 60_000;
/** setTimeout's ceiling (about 24.8 days); a longer wait fires at once. */
const LONGEST_MS = 2 ** 31 - 1;
/** How often a renewal still due is asked about during its grace. */
const RENEWAL_WAIT_MS = 10 * 60_000;

/** Owns the listener and follows the kept ID, regardless of which path changed it. */
export const keepPurchases = fromCallback(() => {
  if (!purchasesOn) return;
  let stopped = false;
  let listening = false;
  let wanted: string | undefined;
  const fail = (error: unknown) => {
    if (!stopped) console.warn('[purchases]', error);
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
      // The cached offering can label this result later; access never waits for the store.
      void offeringPackages().then(() => {
        if (!stopped && applied) apply(applied.info, applied);
      }, fail);
      apply(info, started);
    }).catch((error: unknown) => {
      // Offline, say: the next foreground or settings write tries again, or the listener stays deaf.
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

  // The SDK decides "active" when it fetches and never pushes an expiry, so ask again once the kept period ends.
  let ends: ReturnType<typeof setTimeout> | undefined;
  let armed: string | null = null;
  // Queued behind identity jobs, purchases and restores, so it never overrules one in flight.
  const recheck = (until: string) =>
    void identityTurn(async () => {
      if (stopped || armed !== until) return;
      try {
        if (sdkAccount !== account()?.id) return;
        const started = update();
        await Purchases.invalidateCustomerInfoCache();
        const info = await Purchases.getCustomerInfo();
        if (!stopped) apply(info, started);
      } finally {
        // Still kept with this end (a renewal due, or the read failed): ask again, and once more when
        // the grace is over, so no later source can leave Pro kept past it.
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
    // Every settings write emits; only a new period moves the timer.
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
    // An active Play plan is replaced, not bought beside. Between base plans of one subscription Play
    // takes only CHARGE_FULL_PRICE or WITHOUT_PRORATION; full price now, the rest of the old period
    // carried over, is what the paywall's "today, then each year" line says.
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

/** A closed sheet or a different kept account leaves the result to the SDK listener. */
async function storeResult(
  signal: AbortSignal,
  request: (held: CustomerInfo) => Promise<CustomerInfo>,
): Promise<boolean | null> {
  const session = sessionNow();
  let result: { started: ReturnType<typeof update>; info: CustomerInfo } | null;
  try {
    // The request runs in the identity queue too: the end-of-period check waits behind it. Nobody can
    // sign in or out while Play's sheet covers the app, so identity jobs lose nothing by waiting.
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
