import { Pressable, Text, View } from 'react-native';

import type { Plan } from '@/account/paid';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { capitalise } from '@/lib/text';

import { Radio } from './radio';

/** "a year" or "a month": what one price buys. */
export const period = (plan: Plan) => (plan.id === 'yearly' ? 'a year' : 'a month');

/** The store's plans as radios, each with its price; picked has the amber ring (board 34a). */
export function PlanRadios({
  plans,
  picked,
  disabled,
  onPick,
}: {
  plans: readonly Plan[];
  picked: Plan['id'];
  disabled: boolean;
  onPick: (plan: Plan['id']) => void;
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Plan" className="gap-2">
      {/* Yearly first, whatever order the offering lists its packages in (board 34a). */}
      {plans
        .slice()
        .sort((a, b) => Number(b.id === 'yearly') - Number(a.id === 'yearly'))
        .map((plan) => {
          const on = plan.id === picked;
          const sub = [
            // A month's price says something only beside the year's; short, so the line fits at 360dp.
            plan.id === 'yearly' && plan.perMonth && `${plan.perMonth}/MO`,
            plan.trialDays ? `${plan.trialDays} DAYS FREE` : 'NO TRIAL',
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            // The wrapper clips the ripple to the card's corners; the ring says which is picked.
            <View
              key={plan.id}
              className="overflow-hidden rounded-2xl"
              style={{
                borderWidth: on ? 1.5 : 1,
                borderColor: on ? colors.accent : colors.line,
                backgroundColor: on ? colors.surface : 'transparent',
              }}
            >
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={`${capitalise(plan.id)}, ${plan.price} ${period(plan)}, ${sub.toLowerCase()}`}
                accessibilityState={{ checked: on, disabled }}
                disabled={disabled}
                android_ripple={{ color: colors.line }}
                onPress={() => {
                  if (!on) haptic('select');
                  onPick(plan.id);
                }}
                className="h-18 flex-row items-center gap-3.5 px-4 ios:active:opacity-70"
              >
                <Radio selected={on} />
                <View className="flex-1 gap-1">
                  <Text className="font-sans text-lg tracking-tight text-chalk">
                    {capitalise(plan.id)}
                  </Text>
                  <Text className="font-label text-xs tracking-widest text-muted">{sub}</Text>
                </View>
                <Text className="font-sans text-lg tracking-tight text-chalk">{plan.price}</Text>
              </Pressable>
            </View>
          );
        })}
    </View>
  );
}

/**
 * What the picked plan charges and when, so nobody is surprised: with a trial, today free and the day the
 * price is first taken; without one, a plain line.
 */
export function PlanCharge({ plan }: { plan: Plan }) {
  if (!plan.trialDays)
    return (
      <Text className="font-sans text-sm text-soft">
        {plan.price} today, then each {plan.id === 'yearly' ? 'year' : 'month'} until you cancel.
      </Text>
    );
  const steps = [
    { when: 'TODAY', what: 'Everything in Pro, nothing to pay' },
    {
      when: `DAY ${plan.trialDays}`,
      // The store asks for how often it bills and that it renews, here where the plan is picked.
      what:
        plan.id === 'yearly'
          ? `${plan.price} for the year, then every year until you cancel`
          : `${plan.price} for the month, then every month until you cancel`,
    },
  ];
  return (
    <View accessibilityLabel="How the free days run">
      {steps.map(({ when, what }, i) => (
        <View key={when} className="min-h-7.5 flex-row gap-3.5">
          <View className="w-5 items-center">
            <View className={`mt-1 size-2 rounded-full ${i === 0 ? 'bg-accent' : 'bg-soft'}`} />
            {i < steps.length - 1 && <View className="w-px flex-1 bg-line" />}
          </View>
          <View className="shrink flex-row items-baseline gap-2.5 pb-2">
            <Text className="w-11 font-label text-xs tracking-widest text-muted">{when}</Text>
            <Text className="shrink font-sans text-sm text-soft">{what}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}
