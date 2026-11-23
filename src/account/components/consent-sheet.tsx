import { useActorRef, useSelector } from '@xstate/react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import {
  adsChoice,
  openPrivacyPolicy,
  sharingFacts,
  SharingFact,
} from '@/account/components/sharing-facts';
import { failureText } from '@/account/call';
import { askConsent } from '@/account/ask-consent';
import { adsAsked } from '@/account/install-facts';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Sheet } from '@/components/sheet';
import { SwitchRow } from '@/components/switch-row';
import { TextButton } from '@/components/text-button';
import { TonalButton } from '@/components/tonal-button';
import { useColors } from '@/components/colors';

export function ConsentSheet({ reps, onClose }: { reps: number; onClose: () => void }) {
  const colors = useColors();
  const actor = useActorRef(askConsent, undefined, { complete: onClose });
  const checking = useSelector(actor, (s) => s.matches('checking'));
  const saving = useSelector(actor, (s) => s.matches('saving') || s.matches('failing'));
  const error = useSelector(actor, (s) => s.context.error);
  const traces = useSelector(actor, (s) => s.context.traces);
  const ads = useSelector(actor, (s) => s.context.ads);
  return (
    <Sheet
      open={!checking}
      onDismiss={() => actor.send({ type: 'dismiss' })}
      footer={
        <View className="gap-4">
          {error && (
            <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2.5">
              <Icon
                name={error === 'offline' ? 'wifi_off' : 'error'}
                size={20}
                color={colors.warn}
              />
              <Text className="flex-1 font-sans text-sm text-chalk">
                {error === 'offline' ? t('account:consent.offline') : failureText(error)}
              </Text>
            </View>
          )}
          <View className="gap-2">
            <PrimaryButton
              label={
                saving
                  ? t('account:consent.saving')
                  : adsAsked
                    ? t('account:consent.both')
                    : t('account:consent.one')
              }
              disabled={saving}
              onPress={() => actor.send({ type: 'acceptAll' })}
            />
            <TonalButton
              wide
              label={t('account:consent.save')}
              disabled={saving}
              onPress={() => actor.send({ type: 'save' })}
            />
          </View>
        </View>
      }
    >
      <View className="gap-2.5">
        <Text className="font-label text-xs tracking-widest text-mark">
          {t('account:consent.kicker')}
        </Text>
        <Text
          accessibilityRole="header"
          className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
        >
          {adsAsked ? t('account:consent.titleBoth') : t('account:consent.titleOne')}
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          {reps > 0 ? t('account:consent.lede', { count: reps }) : t('account:consent.ledeWorkout')}
        </Text>
      </View>
      {adsAsked && (
        <SwitchRow
          {...adsChoice()}
          value={ads}
          onChange={(on) => actor.send({ type: 'toggle', kind: 'ads', on })}
          disabled={saving}
        />
      )}
      <View className={adsAsked ? 'gap-6 border-t border-line pt-6' : 'gap-6'}>
        <SwitchRow
          label={t('account:consent.train')}
          note={t('account:consent.trainNote')}
          value={traces}
          onChange={(on) => actor.send({ type: 'toggle', kind: 'traces', on })}
          disabled={saving}
        />
        {sharingFacts().map((fact, i) => (
          <SharingFact key={fact.title} {...fact} color={i === 0 ? colors.mark : undefined} />
        ))}
      </View>
      <View className="items-start">
        <TextButton
          label={t('account:consent.privacy')}
          icon="policy"
          onPress={openPrivacyPolicy}
        />
      </View>
    </Sheet>
  );
}
