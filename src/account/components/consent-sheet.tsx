import { useActorRef, useSelector } from '@xstate/react';
import { Text, View } from 'react-native';

import {
  ADS_CHOICE,
  openPrivacyPolicy,
  SHARING_FACTS,
  SharingFact,
} from '@/account/components/sharing-facts';
import { FAILURE_TEXT } from '@/account/call';
import { askConsent } from '@/account/ask-consent';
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
  const asksAds = useSelector(actor, (s) => s.context.asksAds);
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
                {error === 'offline'
                  ? 'Saving your choices needs the internet. Your videos and the points of your reps stay on this phone until you choose.'
                  : FAILURE_TEXT[error]}
              </Text>
            </View>
          )}
          <View className="gap-2">
            <PrimaryButton
              label={saving ? 'Saving…' : asksAds ? 'Turn on both' : 'Turn it on'}
              disabled={saving}
              onPress={() => actor.send({ type: 'acceptAll' })}
            />
            <TonalButton
              wide
              label="Save choices"
              disabled={saving}
              onPress={() => actor.send({ type: 'save' })}
            />
          </View>
        </View>
      }
    >
      <View className="gap-2.5">
        <Text className="font-label text-xs tracking-widest text-mark">OPTIONAL EXTRAS</Text>
        <Text
          accessibilityRole="header"
          className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
        >
          {asksAds ? 'Two ways to help' : 'Train the coach with us'}
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          {reps > 0 ? `Your ${reps} ${reps === 1 ? 'rep was' : 'reps were'}` : 'Your workout was'}{' '}
          counted from the points the camera tracks on your body. Each choice stays off unless you
          turn it on.
        </Text>
      </View>
      {asksAds && (
        <SwitchRow
          {...ADS_CHOICE}
          value={ads}
          onChange={(on) => actor.send({ type: 'toggle', kind: 'ads', on })}
          disabled={saving}
        />
      )}
      <View className={asksAds ? 'gap-6 border-t border-line pt-6' : 'gap-6'}>
        <SwitchRow
          label="Train the coach"
          note="Share the points the camera tracks on your body to improve the counter. Never video."
          value={traces}
          onChange={(on) => actor.send({ type: 'toggle', kind: 'traces', on })}
          disabled={saving}
        />
        {SHARING_FACTS.map((fact, i) => (
          <SharingFact key={fact.title} {...fact} color={i === 0 ? colors.mark : undefined} />
        ))}
      </View>
      <View className="items-start">
        <TextButton label="Privacy policy" icon="policy" onPress={openPrivacyPolicy} />
      </View>
    </Sheet>
  );
}
