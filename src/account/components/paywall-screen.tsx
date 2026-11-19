import { useActorRef, useSelector } from '@xstate/react';
import type { AndroidSymbol } from 'expo-symbols';
import { useRef } from 'react';
import { Linking, Platform, Text, View } from 'react-native';

import { useAccount } from '@/account/account-live';
import { openPrivacyPolicy } from '@/account/components/sharing-facts';
import { paywall } from '@/account/paywall';
import type { PurchaseProblem } from '@/account/purchases';
import { SERVER_URL } from '@/account/server';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Sheet, type SheetHandle } from '@/components/sheet';
import { TextButton } from '@/components/text-button';

import { period, PlanCharge, PlanRadios } from './paywall-plans';

/** Where the paywall was opened: the Pro thing you reached for leads; `switch` is monthly to yearly. */
export type PaywallFrom = 'builder' | 'freezes' | 'profile' | 'switch';

const STORE = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';
const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play';

type Perk = { icon: AndroidSymbol; title: string; text: string };
// Only what Pro does today: no promises. Short, so three fit above the plans.
const SYNC: Perk = {
  icon: 'cloud_sync',
  title: 'Sync across phones',
  text: 'Every set and challenge, on any phone.',
};
/** Nothing syncs without a Google account: then the line says how to get one. */
const SYNC_SIGNED_OUT = "Sign in with Google, and it's on any phone.";
const BUILD: Perk = {
  icon: 'all_inclusive',
  title: 'Every challenge you build',
  text: 'Unlimited complex challenges. Free keeps only two.',
};
const FREEZE: Perk = {
  icon: 'ac_unit',
  title: 'Streak freezes',
  text: 'Miss a day, keep your streak.',
};
const OPENED: Record<PaywallFrom, { title: string; perks: Perk[] }> = {
  builder: { title: 'Build as many as you like', perks: [BUILD, SYNC, FREEZE] },
  freezes: { title: 'Keep your streak through a missed day', perks: [FREEZE, SYNC, BUILD] },
  profile: { title: 'More for the days you train', perks: [SYNC, BUILD, FREEZE] },
  switch: {
    title: 'Switch to yearly',
    perks: [
      {
        icon: 'event_repeat',
        title: 'Yearly replaces monthly',
        text: 'Now, and what is left of this month is added to the year.',
      },
    ],
  },
};

/** Each problem in words. Only `declined` may say nothing was charged: the store said so. */
const PROBLEM: Record<PurchaseProblem, string> = {
  offline: `You're offline. Prices come from ${STORE} once you're back.`,
  store: `${STORE} didn't answer. Try again in a moment.`,
  declined: "The payment didn't go through. Nothing was charged.",
  pending: 'Your payment is still going through. Pro switches on when it does.',
  unconfirmed: "Your payment went through, but Pro hasn't switched on yet. Tap Restore.",
  unavailable: `Pro needs the ${STORE_NAME} app.`,
  'nothing to restore': `There's no Pro on this ${STORE_NAME} account to restore.`,
};

/**
 * Pro's paywall (board 34a), the native sheet over where you reached for a Pro thing. Plans and prices
 * come from the store (`paywall`'s `plans`), never from here. `onDone` once you are on Pro: bought or
 * restored. Swiping it down, the scrim or Back closes it.
 */
export function PaywallScreen({
  from,
  onClose,
  onDone,
}: {
  from: PaywallFrom;
  onClose: () => void;
  onDone: () => void;
}) {
  const colors = useColors();
  const { account } = useAccount();
  const google = !account.anonymous && !account.signedOut;
  const sheet = useRef<SheetHandle>(null);
  // Yearly is picked from the start; the switch shows no radios, so it stays picked. Nothing to restore.
  const switching = from === 'switch';
  // Bought or restored: the sheet slides away before the route goes, as a swipe would.
  const actor = useActorRef(paywall, undefined, {
    complete: () => void (sheet.current?.hide() ?? Promise.resolve()).then(onDone),
  });
  const snapshot = useSelector(actor, (s) => s);
  const { plans, picked, problem } = snapshot.context;
  const plan = plans?.find(({ id }) => id === picked);
  const buying = snapshot.matches('buying');
  const restoring = snapshot.matches('restoring');
  const loading = snapshot.matches('loading');
  const retry = !plans && problem !== 'unavailable' && snapshot.can({ type: 'RETRY' });
  const opened = OPENED[from];
  const perks = google
    ? opened.perks
    : opened.perks.map((perk) => (perk === SYNC ? { ...SYNC, text: SYNC_SIGNED_OUT } : perk));
  return (
    <Sheet
      ref={sheet}
      open
      onDismiss={onClose}
      footer={
        <View className="gap-1.5">
          {/* Without plans the one thing that helps is asking the store again, so the key does that. */}
          {retry ? (
            <PrimaryButton label="Try again" onPress={() => actor.send({ type: 'RETRY' })} />
          ) : (
            <PrimaryButton
              label={
                buying
                  ? `Waiting for ${STORE}…`
                  : switching
                    ? plan
                      ? `Switch for ${plan.price} ${period(plan)}`
                      : 'Switch'
                    : !plan
                      ? 'Subscribe'
                      : plan.trialDays
                        ? `Start ${plan.trialDays} days free`
                        : `Subscribe for ${plan.price} ${period(plan)}`
              }
              disabled={!snapshot.can({ type: 'BUY' })}
              onPress={() => actor.send({ type: 'BUY' })}
            />
          )}
          {/* The line under the key: a problem when there is one, else what the plan costs after its free
              days or how to cancel. Two lines are kept either way, so the key never moves. */}
          <Text
            accessibilityLiveRegion="polite"
            className={`mt-1 min-h-10 text-center align-middle font-sans text-sm ${problem ? 'text-chalk' : 'text-muted'}`}
          >
            {problem
              ? PROBLEM[problem]
              : plan?.trialDays
                ? `Free for ${plan.trialDays} days, then ${plan.price} ${period(plan)}. Cancel any time in ${STORE}.`
                : `Cancel any time in ${STORE}, in two taps.`}
          </Text>
          <View className="flex-row justify-center gap-1">
            {!switching && (
              <TextButton
                label={restoring ? 'Restoring…' : 'Restore'}
                color={colors.soft}
                disabled={problem === 'unavailable' || !snapshot.can({ type: 'RESTORE' })}
                onPress={() => actor.send({ type: 'RESTORE' })}
              />
            )}
            <TextButton
              label="Terms"
              color={colors.soft}
              onPress={() => void Linking.openURL(`${SERVER_URL}/terms`)}
            />
            <TextButton label="Privacy" color={colors.soft} onPress={openPrivacyPolicy} />
          </View>
        </View>
      }
    >
      <View className="gap-2.5">
        <Text className="font-label text-xs tracking-widest text-mark">REPREPGO PRO</Text>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
          className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
        >
          {opened.title}
        </Text>
      </View>
      <View className="gap-4">
        {perks.map(({ icon, title: name, text }) => (
          <View key={name} className="flex-row items-start gap-4">
            <View className="size-11 items-center justify-center rounded-xl border border-line">
              <Icon name={icon} size={22} />
            </View>
            <View className="shrink gap-1 pt-0.5">
              <Text className="font-sans text-base text-chalk">{name}</Text>
              <Text className="font-sans text-sm text-muted">{text}</Text>
            </View>
          </View>
        ))}
      </View>
      {!switching && (
        <PlanRadios
          plans={plans}
          picked={picked}
          loading={loading}
          disabled={buying || restoring}
          onPick={(id) => actor.send({ type: 'PICK', plan: id })}
        />
      )}
      <PlanCharge plan={plan ?? null} loading={loading} />
    </Sheet>
  );
}
