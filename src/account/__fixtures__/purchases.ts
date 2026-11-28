import { afterEach, beforeEach, expect, vi } from 'vite-plus/test';
import { createActor, waitFor } from 'xstate';

import { paywall } from '@/account/paywall';
import { keepPurchases } from '@/account/purchases';
import { keepAccount } from '@/account/store';
import { LOCAL } from '@/storage/account';
import { migrateDatabase } from '@/storage/__fixtures__/database';
import { clearDatabase } from '@/storage/clear';
import { db } from '@/storage/database';

vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    exists = false;
  },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: store.extra } } }));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: {
    addEventListener: (_type: 'change', listener: (state: string) => void) => {
      store.appState.add(listener);
      return { remove: () => store.appState.delete(listener) };
    },
  },
}));

type Entitlements = {
  reprepgo_pro?: {
    isActive: boolean;
    store: string;
    productIdentifier: string;
    productPlanIdentifier: string | null;
    periodType: string;
    expirationDate: string | null;
    willRenew: boolean;
  };
};
type Info = {
  entitlements: { active: Entitlements; all: Entitlements };
  managementURL: string | null;
};

const store = vi.hoisted(() => {
  vi.stubGlobal('__DEV__', true);
  const annual = {
    packageType: 'ANNUAL',
    product: {
      identifier: 'fitness:long',
      priceString: '£34.99',
      pricePerMonthString: '£2.92',
      defaultOption: {
        freePhase: { billingPeriod: { unit: 'WEEK', value: 1 }, billingCycleCount: 1 },
      },
    },
  };
  const monthly = {
    packageType: 'MONTHLY',
    product: {
      identifier: 'fitness:short',
      priceString: '£6.99',
      pricePerMonthString: '£6.99',
      defaultOption: { freePhase: null },
    },
  };
  const free: Info = { entitlements: { active: {}, all: {} }, managementURL: null };
  const noReceipt = (): Info | null => null;
  return {
    annual,
    monthly,
    free,
    receipt: noReceipt(),
    receiptOwner: '',
    customers: new Map<string, Info>(),
    metaAnonIds: new Map<string, string | null>(),
    extra: { production: false, revenueCat: 'test_public_sdk_key' },
    user: '$RCAnonymousID:phone',
    configured: false,
    listeners: new Set<(info: unknown) => void>(),
    appState: new Set<(state: string) => void>(),
    configure: vi.fn(),
    logIn: vi.fn(),
    logOut: vi.fn(),
    syncPurchasesForResult: vi.fn(),
    getCustomerInfo: vi.fn(),
    invalidateCustomerInfoCache: vi.fn(),
    getOfferings: vi.fn(),
    purchasePackage: vi.fn(),
    restorePurchases: vi.fn(),
    setFBAnonymousID: vi.fn(),
  };
});

vi.mock('react-native-purchases', () => ({
  PACKAGE_TYPE: { ANNUAL: 'ANNUAL', MONTHLY: 'MONTHLY' },
  STORE_REPLACEMENT_MODE: { CHARGE_FULL_PRICE: 'CHARGE_FULL_PRICE' },
  PURCHASES_ERROR_CODE: {
    NETWORK_ERROR: '10',
    OFFLINE_CONNECTION_ERROR: '35',
    PAYMENT_PENDING_ERROR: '20',
    PURCHASE_NOT_ALLOWED_ERROR: '3',
    PURCHASE_INVALID_ERROR: '4',
    PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR: '5',
  },
  default: {
    configure: store.configure,
    isConfigured: async () => store.configured,
    getAppUserID: async () => store.user,
    isAnonymous: async () => store.user.startsWith('$RCAnonymousID:'),
    logIn: store.logIn,
    logOut: store.logOut,
    syncPurchasesForResult: store.syncPurchasesForResult,
    getCustomerInfo: store.getCustomerInfo,
    invalidateCustomerInfoCache: store.invalidateCustomerInfoCache,
    getOfferings: store.getOfferings,
    purchasePackage: store.purchasePackage,
    restorePurchases: store.restorePurchases,
    setFBAnonymousID: store.setFBAnonymousID,
    addCustomerInfoUpdateListener: (listener: (info: unknown) => void) =>
      store.listeners.add(listener),
    removeCustomerInfoUpdateListener: (listener: (info: unknown) => void) =>
      store.listeners.delete(listener),
  },
}));

function subscribed(plan = 'long', trial = true): Info {
  const active: Entitlements = {
    reprepgo_pro: {
      isActive: true,
      store: 'PLAY_STORE',
      productIdentifier: 'fitness',
      productPlanIdentifier: plan,
      periodType: trial ? 'TRIAL' : 'NORMAL',
      expirationDate: '2026-12-01T12:00:00Z',
      willRenew: true,
    },
  };
  return {
    entitlements: { active, all: active },
    managementURL: 'https://play.google.com/store/account/subscriptions',
  };
}
const lifetimeActive: Entitlements = {
  reprepgo_pro: {
    isActive: true,
    store: 'PROMOTIONAL',
    productIdentifier: 'retired-promo',
    productPlanIdentifier: null,
    periodType: 'NORMAL',
    expirationDate: null,
    willRenew: false,
  },
};
const lifetime: Info = {
  entitlements: { active: lifetimeActive, all: lifetimeActive },
  managementURL: null,
};
const customer = () => store.customers.get(store.user) ?? store.free;
const offers = () => ({ current: { availablePackages: [store.monthly, store.annual] } });
const actors: { stop: () => void }[] = [];
function startPurchases() {
  const actor = createActor(keepPurchases).start();
  actors.push(actor);
  return actor;
}
async function openPaywall() {
  const actor = createActor(paywall, { input: { from: 'profile' } }).start();
  actors.push(actor);
  await waitFor(actor, (s) => s.matches('ready') || s.matches('problem'));
  return actor;
}
function foreground() {
  for (const listener of store.appState) listener('active');
}
function push(info: Info) {
  store.customers.set(store.user, info);
  for (const listener of store.listeners) listener(info);
}
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(async () => {
  await migrateDatabase();
  db().transaction((tx) => clearDatabase(tx));
  keepAccount(LOCAL);
  vi.stubGlobal('__DEV__', true);
  store.extra.production = false;
  store.extra.revenueCat = 'test_public_sdk_key';
  store.customers.clear();
  store.metaAnonIds.clear();
  store.setFBAnonymousID.mockImplementation(async (id: string | null) => {
    store.metaAnonIds.set(store.user, id);
  });
  store.receipt = null;
  store.receiptOwner = '';
  store.user = '$RCAnonymousID:phone';
  store.configured = false;
  store.configure.mockImplementation(({ appUserID }: { appUserID?: string | null }) => {
    store.configured = true;
    if (appUserID) store.user = appUserID;
  });
  store.getCustomerInfo.mockImplementation(async () => customer());
  store.invalidateCustomerInfoCache.mockReset();
  store.logIn.mockImplementation(async (id: string) => {
    store.user = id;
    return { customerInfo: customer(), created: true };
  });
  store.logOut.mockImplementation(async () => {
    if (store.user.startsWith('$RCAnonymousID:'))
      throw new Error('Cannot log out an anonymous user');
    store.user = '$RCAnonymousID:new';
    return customer();
  });
  store.syncPurchasesForResult.mockImplementation(async () => {
    if (store.receipt) {
      store.customers.set(store.receiptOwner, store.free);
      store.customers.set(store.user, store.receipt);
      store.receiptOwner = store.user;
    }
    return { customerInfo: customer() };
  });
  store.getOfferings.mockResolvedValue(offers());
  store.purchasePackage.mockImplementation(async (pack: { packageType: string }) => {
    const info = subscribed(
      pack.packageType === 'ANNUAL' ? 'long' : 'short',
      pack.packageType === 'ANNUAL',
    );
    store.customers.set(store.user, info);
    store.receipt = info;
    store.receiptOwner = store.user;
    return { customerInfo: info };
  });
  store.restorePurchases.mockImplementation(async () => store.receipt ?? customer());
});

afterEach(() => {
  for (const actor of actors.splice(0)) actor.stop();
  expect(store.listeners.size).toBe(0);
  expect(store.appState.size).toBe(0);
});

export {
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
};
export type { Info };
