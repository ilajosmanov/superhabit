import { useActorRef, useSelector } from '@xstate/react';
import { Text, View } from 'react-native';

import { openPrivacyPolicy, SHARING_FACTS, SharingFact } from '@/account/components/sharing-facts';
import { FAILURE_TEXT } from '@/account/call';
import { consent } from '@/account/consent';
import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { TextButton } from '@/components/text-button';
import { TonalButton } from '@/components/tonal-button';
import { useColors } from '@/components/colors';

/**
 * The one question, after the first saved workout that recorded a trace: share the points your `reps` were
 * counted from? Share and Not now weigh the same; swiping it away is Not now. `onClose` once, when the
 * machine is done: answered, swiped away (at once; the no goes on behind it), or offline before it opened.
 */
export function ConsentSheet({ reps, onClose }: { reps: number; onClose: () => void }) {
  const colors = useColors();
  const actor = useActorRef(consent, undefined, { complete: onClose });
  const checking = useSelector(actor, (s) => s.matches('checking'));
  const saving = useSelector(actor, (s) => s.matches('saving') || s.matches('failing'));
  const error = useSelector(actor, (s) => s.context.error);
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
                  ? 'Sharing needs the internet. Your points stay on this phone, unshared, until you choose.'
                  : FAILURE_TEXT[error]}
              </Text>
            </View>
          )}
          {/* Equal weight: neither answer is the default. Both wait while Share runs. */}
          <View className="flex-row gap-3">
            <View className="flex-1">
              <TonalButton
                wide
                label="Not now"
                disabled={saving}
                onPress={() => actor.send({ type: 'notNow' })}
              />
            </View>
            <View className="flex-1">
              <TonalButton
                wide
                label={saving ? 'Sharing…' : 'Share'}
                disabled={saving}
                onPress={() => actor.send({ type: 'agree' })}
              />
            </View>
          </View>
        </View>
      }
    >
      <View className="gap-2.5">
        <Text className="font-label text-xs tracking-widest text-mark">ONE QUESTION</Text>
        <Text
          accessibilityRole="header"
          className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
        >
          Train the coach with us
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          {reps > 0 ? `Your ${reps} ${reps === 1 ? 'rep was' : 'reps were'}` : 'Your workout was'}{' '}
          counted from the points the camera tracks on your body. Share them to improve the counter?
          Never video.
        </Text>
      </View>
      <View className="gap-6">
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
