import { useActorRef, useSelector } from '@xstate/react';
import type { AndroidSymbol } from 'expo-symbols';
import { useRef } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { t } from 'i18next';

import { useAccount } from '@/account/account-live';
import { openPrivacyPolicy } from '@/account/components/sharing-facts';
import { paywall } from '@/account/paywall';
import type { PurchaseProblem } from '@/account/purchases';
import { SERVER_URL } from '@/account/server';
import { useColors } from '@/components/colors';
import type { PaywallFrom } from '@/components/usage';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Sheet, type SheetHandle } from '@/components/sheet';
import { TextButton } from '@/components/text-button';

import { PlanCharge, PlanRadios } from './paywall-plans';
import { ProSceneView, type ProScene } from './pro-scenes';

const PLATFORM = Platform.OS === 'ios' ? 'ios' : 'android';
const store = () => t(`account:store.${PLATFORM}`);

type Perk = { icon: AndroidSymbol; title: string };
const perks = () =>
  ({
    sync: { icon: 'cloud_sync', title: t('account:paywall.sync') },
    build: { icon: 'all_inclusive', title: t('account:paywall.build') },
    freeze: { icon: 'ac_unit', title: t('account:paywall.freeze') },
  }) satisfies Record<string, Perk>;
function opened(from: Exclude<PaywallFrom, 'switch'>): {
  title: string;
  scene: ProScene;
  caption: string;
  also: Perk[];
} {
  const { sync, build, freeze } = perks();
  if (from === 'builder')
    return {
      title: t('account:paywall.builderTitle'),
      scene: 'build',
      caption: t('account:paywall.builderCaption'),
      also: [sync, freeze],
    };
  if (from === 'freezes')
    return {
      title: t('account:paywall.freezesTitle'),
      scene: 'freeze',
      caption: t('account:paywall.freezesCaption'),
      also: [sync, build],
    };
  return {
    title: t('account:paywall.profileTitle'),
    scene: 'sync',
    caption: t('account:paywall.syncCaption'),
    also: [build, freeze],
  };
}
const SWITCH_ICON = 'event_repeat';

const problemText = (problem: PurchaseProblem) =>
  t(`account:paywall.problem.${problem === 'nothing to restore' ? 'nothingToRestore' : problem}`, {
    store: store(),
    storeName: t(`account:storeName.${PLATFORM}`),
  });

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
  const shown = from === 'switch' ? null : opened(from);
  return (
    <Sheet
      ref={sheet}
      open
      onDismiss={onClose}
      footer={
        <View className="gap-1.5">
          {retry ? (
            <PrimaryButton
              label={t('account:paywall.tryAgain')}
              onPress={() => actor.send({ type: 'RETRY' })}
            />
          ) : (
            <PrimaryButton
              label={
                buying
                  ? t('account:paywall.waiting', { store: store() })
                  : switching
                    ? plan
                      ? t(`account:paywall.switchFor.${plan.id}`, { price: plan.price })
                      : t('account:paywall.switch')
                    : !plan
                      ? t('account:paywall.subscribe')
                      : plan.trialDays
                        ? t('account:paywall.startFree', { count: plan.trialDays })
                        : t(`account:paywall.subscribeFor.${plan.id}`, { price: plan.price })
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
              ? problemText(problem)
              : plan?.trialDays
                ? t(`account:paywall.freeThen.${plan.id}`, {
                    count: plan.trialDays,
                    price: plan.price,
                    store: store(),
                  })
                : t('account:paywall.cancelAnyTime', { store: store() })}
          </Text>
          <View className="flex-row justify-center gap-1">
            {!switching && (
              <TextButton
                label={restoring ? t('account:paywall.restoring') : t('account:paywall.restore')}
                color={colors.soft}
                disabled={problem === 'unavailable' || !snapshot.can({ type: 'RESTORE' })}
                onPress={() => actor.send({ type: 'RESTORE' })}
              />
            )}
            <TextButton
              label={t('account:paywall.terms')}
              color={colors.soft}
              onPress={() => void Linking.openURL(`${SERVER_URL}/terms`)}
            />
            <TextButton
              label={t('account:paywall.privacy')}
              color={colors.soft}
              onPress={openPrivacyPolicy}
            />
          </View>
        </View>
      }
    >
      <View className="gap-2.5">
        <Text className="font-label text-xs tracking-widest text-mark">
          {t('account:paywall.kicker')}
        </Text>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
          className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
        >
          {shown?.title ?? t('account:paywall.switchTitle')}
        </Text>
      </View>
      {shown ? (
        <>
          <View className="gap-2.5">
            <ProSceneView scene={shown.scene} />
            <Text className="font-sans text-sm text-muted">
              {shown.scene === 'sync' && !google
                ? t('account:paywall.syncSignedOut')
                : shown.caption}
            </Text>
          </View>
          <View className="gap-2">
            <Text className="font-label text-xs tracking-widest text-muted">
              {t('account:paywall.also')}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {shown.also.map(({ icon, title }) => (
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
              <Icon name={SWITCH_ICON} size={22} />
            </View>
            <View className="shrink gap-1 pt-0.5">
              <Text className="font-sans text-base text-chalk">
                {t('account:paywall.switchName')}
              </Text>
              <Text className="font-sans text-sm text-muted">
                {t('account:paywall.switchText')}
              </Text>
            </View>
          </View>
          <PlanCharge plan={plan ?? null} loading={loading} />
        </>
      )}
    </Sheet>
  );
}
