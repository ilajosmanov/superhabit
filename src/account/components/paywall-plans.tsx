import { Pressable, Text, View, type ViewStyle } from 'react-native';
import Animated, { type CSSAnimationProperties } from 'react-native-reanimated';

import type { Plan } from '@/account/store';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { capitalise } from '@/lib/text';

import { Radio } from './radio';

/** "a year" or "a month": what one price buys. */
export const period = (plan: Plan) => (plan.id === 'yearly' ? 'a year' : 'a month');

/** The plans every offering has, in the order they show, before the store has priced them. */
const IDS: readonly Plan['id'][] = ['yearly', 'monthly'];

/** The store's words fade in where their placeholders held the room. */
const ARRIVE: CSSAnimationProperties = {
  animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
  animationDuration: '250ms',
  animationTimingFunction: 'ease-out',
};
/** A placeholder breathes while the store answers and holds still once it has failed. */
const BREATHE: CSSAnimationProperties = {
  animationName: { from: { opacity: 1 }, to: { opacity: 0.45 } },
  animationDuration: '900ms',
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationTimingFunction: 'ease-in-out',
};

/** Where a word from the store will go: its line's height, a bar of `width`. */
function Pending({ width, height, loading }: { width: number; height: number; loading: boolean }) {
  return (
    <View style={{ height }} className="justify-center">
      <Animated.View
        className="rounded-full bg-line"
        style={[{ width, height: 10 } satisfies ViewStyle, loading ? BREATHE : { opacity: 0.6 }]}
      />
    </View>
  );
}

/**
 * The store's plans as radios, each with its price; picked has the amber ring (board 34a). Until the store
 * has priced them (`plans` null) each card keeps its place and size with placeholders, so the sheet never
 * grows when the prices come; `loading` says whether they are still coming.
 */
export function PlanRadios({
  plans,
  picked,
  disabled,
  loading,
  onPick,
}: {
  plans: readonly Plan[] | null;
  picked: Plan['id'];
  disabled: boolean;
  loading: boolean;
  onPick: (plan: Plan['id']) => void;
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Plan" className="gap-2">
      {/* Yearly first, whatever order the offering lists its packages in (board 34a). */}
      {IDS.map((id) => plans?.find((plan) => plan.id === id) ?? id).map((plan) => {
        if (typeof plan === 'string')
          return (
            // A priced card's frame (border outside its row), so nothing moves when the prices come.
            <View
              key={plan}
              accessibilityLabel={`${capitalise(plan)}, ${loading ? 'price loading' : 'price unavailable'}`}
              accessibilityState={{ disabled: true, busy: loading }}
              className="overflow-hidden rounded-2xl"
              style={{
                borderWidth: plan === picked ? 1.5 : 1,
                borderColor: plan === picked ? colors.accent : colors.line,
                backgroundColor: plan === picked ? colors.surface : 'transparent',
              }}
            >
              <View className="h-18 flex-row items-center gap-3.5 px-4">
                <Radio selected={plan === picked} />
                <View className="flex-1 gap-1">
                  <Text className="font-sans text-lg tracking-tight text-chalk">
                    {capitalise(plan)}
                  </Text>
                  <Pending width={plan === 'yearly' ? 132 : 64} height={16} loading={loading} />
                </View>
                <Pending width={72} height={28} loading={loading} />
              </View>
            </View>
          );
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
                <Animated.Text
                  className="font-label text-xs tracking-widest text-muted"
                  style={ARRIVE}
                >
                  {sub}
                </Animated.Text>
              </View>
              <Animated.Text className="font-sans text-lg tracking-tight text-chalk" style={ARRIVE}>
                {plan.price}
              </Animated.Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/**
 * What the picked plan charges and when, so nobody is surprised: with a trial, today free and the day the
 * price is first taken; without one, a plain line. Before the store answers (`plan` null) it holds a
 * trial's two steps as placeholders, since most who open the paywall get one.
 */
export function PlanCharge({ plan, loading }: { plan: Plan | null; loading: boolean }) {
  if (plan && !plan.trialDays)
    return (
      <Animated.Text className="font-sans text-sm text-soft" style={ARRIVE}>
        {plan.price} today, then each {plan.id === 'yearly' ? 'year' : 'month'} until you cancel.
      </Animated.Text>
    );
  const steps = plan?.trialDays
    ? [
        { when: 'TODAY', what: 'Everything in Pro, nothing to pay' },
        {
          when: `DAY ${plan.trialDays}`,
          // The store asks for how often it bills and that it renews, here where the plan is picked.
          what:
            plan.id === 'yearly'
              ? `${plan.price} for the year, then every year until you cancel`
              : `${plan.price} for the month, then every month until you cancel`,
        },
      ]
    : null;
  return (
    <View accessibilityLabel={steps ? 'How the free days run' : undefined}>
      {[0, 1].map((i) => {
        const step = steps?.[i];
        return (
          <View key={i} className="min-h-7.5 flex-row gap-3.5">
            <View className="w-5 items-center">
              <View className={`mt-1 size-2 rounded-full ${i === 0 ? 'bg-accent' : 'bg-soft'}`} />
              {i === 0 && <View className="w-px flex-1 bg-line" />}
            </View>
            {step ? (
              <Animated.View className="shrink flex-row items-baseline gap-2.5 pb-2" style={ARRIVE}>
                <Text className="w-11 font-label text-xs tracking-widest text-muted">
                  {step.when}
                </Text>
                <Text className="shrink font-sans text-sm text-soft">{step.what}</Text>
              </Animated.View>
            ) : (
              <View className="flex-row gap-2.5 pb-2">
                <Pending width={44} height={20} loading={loading} />
                <View>
                  <Pending width={i === 0 ? 200 : 236} height={20} loading={loading} />
                  {i === 1 && <Pending width={120} height={20} loading={loading} />}
                </View>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}
