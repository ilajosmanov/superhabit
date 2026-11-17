import { useActorRef, useSelector } from '@xstate/react';
import type { AndroidSymbol } from 'expo-symbols';
import { Linking, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openPrivacyPolicy } from '@/account/components/sharing-facts';
import { paywall } from '@/account/paywall';
import type { PurchaseProblem } from '@/account/purchases';
import { SERVER_URL } from '@/account/server';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { PrimaryButton } from '@/components/primary-button';
import { TextButton } from '@/components/text-button';

import { period, PlanCharge, PlanRadios } from './paywall-plans';

/** Where the paywall was opened: the Pro thing you reached for leads. */
export type PaywallFrom = 'builder' | 'freezes' | 'profile';

const STORE = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';
const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play';

type Perk = { icon: AndroidSymbol; title: string; text: string };
// Only what Pro does today: no promises.
const BUILD: Perk = {
  icon: 'all_inclusive',
  title: 'Every challenge you build',
  text: 'Circuits, ladders and parts, no limit. Free keeps two.',
};
const FREEZE: Perk = {
  icon: 'ac_unit',
  title: 'Streak freezes',
  text: 'Every 7 days in a row earns one. A missed day takes a freeze, not your streak.',
};
const OPENED: Record<PaywallFrom, { title: string; perks: Perk[] }> = {
  builder: { title: 'Build as many as you like', perks: [BUILD, FREEZE] },
  freezes: { title: 'Keep your streak through a missed day', perks: [FREEZE, BUILD] },
  profile: { title: 'More for the days you train', perks: [BUILD, FREEZE] },
};

/** Each problem in words. Only `declined` may say nothing was charged: the store said so. */
const PROBLEM: Record<PurchaseProblem, string> = {
  offline: 'No internet. Pro needs it to start.',
  store: `Couldn't reach ${STORE}. Try again.`,
  declined: "The payment didn't go through. Nothing was charged.",
  pending: 'Your payment is still going through. Pro switches on when it does.',
  unconfirmed: "Your payment went through, but Pro hasn't switched on yet. Tap Restore.",
  unavailable: 'Pro needs the store app.',
  'nothing to restore': `There's no Pro on this ${STORE_NAME} account to restore.`,
};
/** Problems that trying again may mend; without plans any problem but `unavailable` offers it too. */
const RETRIES: readonly PurchaseProblem[] = ['offline', 'store'];

/**
 * Pro's paywall (board 34a), a full-screen modal over where you reached for a Pro thing. Plans and prices
 * come from the store (`paywall`'s `plans`), never from here. `onDone` once you are on Pro: bought or
 * restored. Close is always there.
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
  const { top, bottom } = useSafeAreaInsets();
  const actor = useActorRef(paywall, undefined, { complete: onDone });
  const snapshot = useSelector(actor, (s) => s);
  const { plans, picked, problem } = snapshot.context;
  const plan = plans?.find(({ id }) => id === picked);
  const buying = snapshot.matches('buying');
  const restoring = snapshot.matches('restoring');
  const { title, perks } = OPENED[from];
  return (
    <View className="flex-1 bg-ground" style={{ paddingTop: top + 20 }}>
      <View className="h-12 flex-row items-center gap-1 px-1">
        <IconButton icon="close" label="Close" onPress={onClose} />
        <Text className="font-label text-xs tracking-widest text-mark">REPREPGO PRO</Text>
      </View>
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-5 px-6 pt-3 pb-4"
      >
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
          className="font-sans text-4xl font-extralight leading-tight tracking-tighter text-chalk"
        >
          {title}
        </Text>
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
          <Text className="font-sans text-sm text-soft">
            The camera, our challenges and the league stay free.
          </Text>
        </View>
        {plans && (
          <PlanRadios
            plans={plans}
            picked={picked}
            disabled={buying || restoring}
            onPick={(id) => actor.send({ type: 'PICK', plan: id })}
          />
        )}
        {plan && <PlanCharge plan={plan} />}
      </ScrollView>

      <View className="gap-1.5 px-6 pt-4" style={{ paddingBottom: bottom + 12 }}>
        {problem && (
          <View accessibilityLiveRegion="polite" className="mb-2 flex-row items-center gap-2.5">
            <Icon
              name={
                problem === 'offline' ? 'wifi_off' : problem === 'pending' ? 'schedule' : 'error'
              }
              size={20}
              color={colors.warn}
            />
            <Text className="flex-1 font-sans text-sm text-chalk">{PROBLEM[problem]}</Text>
            {(RETRIES.includes(problem) || !plans) &&
              problem !== 'unavailable' &&
              snapshot.can({ type: 'RETRY' }) && (
                <TextButton label="Retry" edge onPress={() => actor.send({ type: 'RETRY' })} />
              )}
          </View>
        )}
        <PrimaryButton
          label={
            buying
              ? `Waiting for ${STORE}…`
              : !plan
                ? 'Subscribe'
                : plan.trialDays
                  ? `Start ${plan.trialDays} days free`
                  : `Subscribe for ${plan.price} ${period(plan)}`
          }
          disabled={!snapshot.can({ type: 'BUY' })}
          onPress={() => actor.send({ type: 'BUY' })}
        />
        <Text className="mt-1 text-center font-sans text-sm text-muted">
          Cancel any time in {STORE}, in two taps.
        </Text>
        <View className="flex-row justify-center gap-1">
          <TextButton
            label={restoring ? 'Restoring…' : 'Restore'}
            color={colors.soft}
            disabled={problem === 'unavailable' || !snapshot.can({ type: 'RESTORE' })}
            onPress={() => actor.send({ type: 'RESTORE' })}
          />
          <TextButton
            label="Terms"
            color={colors.soft}
            onPress={() => void Linking.openURL(`${SERVER_URL}/terms`)}
          />
          <TextButton label="Privacy" color={colors.soft} onPress={openPrivacyPolicy} />
        </View>
      </View>
    </View>
  );
}
