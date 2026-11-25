import { Pressable, Text, View, type ViewStyle } from 'react-native';
import Animated, { type CSSAnimationProperties } from 'react-native-reanimated';
import { t } from 'i18next';

import type { Plan } from '@/account/store';
import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';

import { Radio } from '@/components/radio';

const period = (plan: Plan) => t(`account:plans.period.${plan.id}`);
const planName = (id: Plan['id']) => t(`account:plans.name.${id}`);

const IDS: readonly Plan['id'][] = ['yearly', 'monthly'];

const ARRIVE: CSSAnimationProperties = {
  animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
  animationDuration: '250ms',
  animationTimingFunction: 'ease-out',
};
const BREATHE: CSSAnimationProperties = {
  animationName: { from: { opacity: 1 }, to: { opacity: 0.45 } },
  animationDuration: '900ms',
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationTimingFunction: 'ease-in-out',
};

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
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('account:plans.label')}
      className="gap-2"
    >
      {IDS.map((id) => plans?.find((plan) => plan.id === id) ?? id).map((plan) => {
        if (typeof plan === 'string')
          return (
            <View
              key={plan}
              accessibilityLabel={t(
                loading ? 'account:plans.loading' : 'account:plans.unavailable',
                {
                  plan: planName(plan),
                },
              )}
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
                    {planName(plan)}
                  </Text>
                  <Pending width={plan === 'yearly' ? 132 : 64} height={16} loading={loading} />
                </View>
                <Pending width={72} height={28} loading={loading} />
              </View>
            </View>
          );
        const on = plan.id === picked;
        const sub = [
          plan.id === 'yearly' &&
            plan.perMonth &&
            t('account:plans.perMonth', { price: plan.perMonth }),
          plan.trialDays
            ? t('account:plans.daysFree', { count: plan.trialDays })
            : t('account:plans.noTrial'),
        ]
          .filter(Boolean)
          .join(' · ');
        return (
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
              accessibilityLabel={t('account:plans.radio', {
                plan: planName(plan.id),
                price: plan.price,
                period: period(plan),
                sub: sub.toLocaleLowerCase(),
              })}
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
                  {planName(plan.id)}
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

export function PlanCharge({ plan, loading }: { plan: Plan | null; loading: boolean }) {
  if (plan && !plan.trialDays)
    return (
      <Animated.Text className="font-sans text-sm text-soft" style={ARRIVE}>
        {t(`account:plans.charge.${plan.id}`, { price: plan.price })}
      </Animated.Text>
    );
  const steps = plan?.trialDays
    ? [
        { when: t('account:plans.today'), what: t('account:plans.todayWhat') },
        {
          when: t('account:plans.day', { day: plan.trialDays }),
          what: t(`account:plans.then.${plan.id}`, { price: plan.price }),
        },
      ]
    : null;
  return (
    <View accessibilityLabel={steps ? t('account:plans.howFree') : undefined}>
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
