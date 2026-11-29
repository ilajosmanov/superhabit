import { useActorRef, useSelector } from '@xstate/react';
import type { AndroidSymbol } from 'expo-symbols';
import { useRef } from 'react';
import { Linking, Platform, Text, View } from 'react-native';

import { useAccount } from '@/account/account-live';
import { openPrivacyPolicy } from '@/account/components/sharing-facts';
import { paywall } from '@/account/paywall';
import type { PurchaseProblem } from '@/account/purchases';
import type { Account } from '@/storage/account';
import { SERVER_URL } from '@/account/server';
import { SignInButton } from '@/account/components/sign-in-card';
import { useColors } from '@/components/colors';
import type { PaywallFrom } from '@/components/usage';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Sheet, type SheetHandle } from '@/components/sheet';
import { TextButton } from '@/components/text-button';

import { period, PlanCharge, PlanRadios } from './paywall-plans';
import { ProSceneView, type ProScene } from './pro-scenes';

const STORE = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';
const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play';

type Perk = { icon: AndroidSymbol; title: string };
const SYNC: Perk = { icon: 'cloud_sync', title: 'Sync across phones' };
const BUILD: Perk = { icon: 'all_inclusive', title: 'Every challenge you build' };
const FREEZE: Perk = { icon: 'ac_unit', title: 'Streak freezes' };
const SYNC_CAPTION =
  'Your challenges, workouts and videos on any phone you sign in on. Free keeps them on this phone.';
const SIGN_IN_FIRST =
  'Pro goes with your Google account, so it and your progress come back on any phone.';
const OPENED: Record<
  Exclude<PaywallFrom, 'switch'>,
  { title: string; scene: ProScene; caption: string; also: Perk[] }
> = {
  arenas: {
    title: 'Run as many arenas as you like',
    scene: 'arenas',
    caption:
      'Start a new arena while yours still runs, as many side by side as you like. Free runs one of your own at a time.',
    also: [SYNC, BUILD],
  },
  builder: {
    title: 'Build as many as you like',
    scene: 'build',
    caption: 'Circuits, ladders and parts, as many as you like. Free keeps two at a time.',
    also: [SYNC, FREEZE],
  },
  coach: {
    title: 'A look back at every month',
    scene: 'coach',
    caption:
      'What got stronger and what slipped in your last 30 days, and challenges for the next month, started in one tap.',
    also: [SYNC, BUILD],
  },
  freezes: {
    title: 'Keep your streak through a missed day',
    scene: 'freeze',
    caption:
      'Your streak earns freezes as it grows. A missed day uses one, and the streak runs on.',
    also: [SYNC, BUILD],
  },
  profile: {
    title: 'More for the days you train',
    scene: 'sync',
    caption: SYNC_CAPTION,
    also: [BUILD, FREEZE],
  },
};
const SWITCH = {
  title: 'Switch to yearly',
  icon: 'event_repeat',
  name: 'Yearly replaces monthly',
  text: 'Now, and what is left of this month is added to the year.',
} as const;

const PROBLEM: Record<PurchaseProblem, string> = {
  offline: `You're offline. Prices come from ${STORE} once you're back.`,
  store: `${STORE} didn't answer. Try again in a moment.`,
  declined: "The payment didn't go through. Nothing was charged.",
  pending: 'Your payment is still going through. Pro switches on when it does.',
  unconfirmed: "Your payment went through, but Pro hasn't switched on yet. Tap Restore.",
  unavailable: `Pro needs the ${STORE_NAME} app.`,
  'nothing to restore': `There's no Pro on this ${STORE_NAME} account to restore.`,
};

export function PaywallScreen({
  from,
  onClose,
  onDone,
  onReplace,
}: {
  from: PaywallFrom;
  onClose: () => void;
  onDone: () => void;
  onReplace: (next: Account) => void;
}) {
  const colors = useColors();
  const { account } = useAccount();
  const google = !account.anonymous && !account.signedOut;
  const sheet = useRef<SheetHandle>(null);
  const switching = from === 'switch';
  const actor = useActorRef(
    paywall,
    { input: { from } },
    {
      complete: () => void (sheet.current?.hide() ?? Promise.resolve()).then(onDone),
    },
  );
  const snapshot = useSelector(actor, (s) => s);
  const { plans, picked, problem } = snapshot.context;
  const plan = plans?.find(({ id }) => id === picked);
  const buying = snapshot.matches('buying');
  const restoring = snapshot.matches('restoring');
  const loading = snapshot.matches('loading');
  const retry = !plans && problem !== 'unavailable' && snapshot.can({ type: 'RETRY' });
  const opened = switching ? null : OPENED[from];
  return (
    <Sheet
      ref={sheet}
      open
      onDismiss={onClose}
      footer={
        <View className="gap-1.5">
          {retry ? (
            <PrimaryButton label="Try again" onPress={() => actor.send({ type: 'RETRY' })} />
          ) : !google ? (
            <SignInButton onReplace={onReplace} />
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
          <Text
            accessibilityLiveRegion="polite"
            className={`mt-1 min-h-10 text-center align-middle font-sans text-sm ${problem ? 'text-chalk' : 'text-muted'}`}
          >
            {problem
              ? PROBLEM[problem]
              : !google
                ? SIGN_IN_FIRST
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
          {opened?.title ?? SWITCH.title}
        </Text>
      </View>
      {opened ? (
        <>
          <View className="gap-2.5">
            <ProSceneView scene={opened.scene} />
            <Text className="font-sans text-sm text-muted">{opened.caption}</Text>
          </View>
          <View className="gap-2">
            <Text className="font-label text-xs tracking-widest text-muted">ALSO IN PRO</Text>
            <View className="flex-row flex-wrap gap-2">
              {opened.also.map(({ icon, title }) => (
                <View
                  key={title}
                  className="h-8 flex-row items-center gap-1.5 rounded-lg border border-line pr-3 pl-2"
                >
                  <Icon name={icon} size={18} />
                  <Text className="font-sans text-sm text-soft">{title}</Text>
                </View>
              ))}
            </View>
          </View>
          <PlanRadios
            plans={plans}
            picked={picked}
            loading={loading}
            disabled={buying || restoring}
            onPick={(id) => actor.send({ type: 'PICK', plan: id })}
          />
        </>
      ) : (
        <>
          <View className="flex-row items-start gap-4">
            <View className="size-11 items-center justify-center rounded-xl border border-line">
              <Icon name={SWITCH.icon} size={22} />
            </View>
            <View className="shrink gap-1 pt-0.5">
              <Text className="font-sans text-base text-chalk">{SWITCH.name}</Text>
              <Text className="font-sans text-sm text-muted">{SWITCH.text}</Text>
            </View>
          </View>
          <PlanCharge plan={plan ?? null} loading={loading} />
        </>
      )}
    </Sheet>
  );
}
