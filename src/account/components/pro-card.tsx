import { useRouter } from 'expo-router';
import { Linking, Platform, Text, View } from 'react-native';
import { t } from 'i18next';

import type { Pro } from '@/account/store';
import { Tag } from '@/components/tag';
import { TonalButton } from '@/components/tonal-button';
import { useToday } from '@/components/today';
import { dateLocale, daysBetween, today as dayOf } from '@/lib/day';

export const store = () => t(`account:store.${Platform.OS === 'ios' ? 'ios' : 'android'}`);

const dateWords = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

function words({ plan, trial, until, renews }: Pro, today: string) {
  if (!until) return { tag: t('account:proCard.pro'), line: t('account:proCard.onPro') };
  const date = dateWords(until);
  if (trial) {
    const left = Math.max(0, daysBetween(today, dayOf(new Date(until))));
    return {
      tag:
        left === 0
          ? t('account:proCard.trialEndsToday')
          : t('account:proCard.trialLeft', { count: left }),
      line: renews
        ? left === 0
          ? t('account:proCard.trialRenewsToday')
          : t('account:proCard.trialRenewsOn', { date })
        : left === 0
          ? t('account:proCard.trialEndsTodayLine')
          : t('account:proCard.trialEndsOn', { date }),
    };
  }
  return {
    tag: plan ? t(`account:proCard.plan.${plan}`) : t('account:proCard.pro'),
    line: renews ? t('account:proCard.renewsOn', { date }) : t('account:proCard.endsOn', { date }),
    note: renews
      ? t('account:proCard.cancelNote', { store: store() })
      : t('account:proCard.staysNote'),
  };
}

export function ProCard({ pro }: { pro: Pro | null }) {
  const router = useRouter();
  const today = useToday();
  const { tag, line, note }: { tag?: string; line: string; note?: string } = pro
    ? words(pro, today)
    : {
        line: t('account:proCard.pitch'),
        note: t('account:proCard.plans'),
      };
  const manage = pro?.manage;
  return (
    <View className="items-start gap-1.5 rounded-2xl bg-surface p-4">
      <View className="flex-row items-center gap-2">
        <Text accessibilityRole="header" className="font-label text-xs tracking-widest text-mark">
          {t('account:proCard.title')}
        </Text>
        {tag && <Tag label={tag} />}
      </View>
      <Text className="font-sans text-base text-chalk">{line}</Text>
      {note && <Text className="font-sans text-sm text-muted">{note}</Text>}
      {!pro ? (
        <View className="mt-2">
          <TonalButton
            label={t('account:proCard.see')}
            icon="all_inclusive"
            onPress={() => router.push({ pathname: '/pro', params: { from: 'profile' } })}
          />
        </View>
      ) : (
        (manage || pro.plan === 'monthly') && (
          <View className="mt-2 flex-row flex-wrap gap-2">
            {pro.plan === 'monthly' && (
              <TonalButton
                label={t('account:proCard.switch')}
                icon="event_repeat"
                onPress={() => router.push({ pathname: '/pro', params: { from: 'switch' } })}
              />
            )}
            {manage && (
              <TonalButton
                label={t('account:proCard.manage', { store: store() })}
                icon="open_in_new"
                onPress={() => void Linking.openURL(manage)}
              />
            )}
          </View>
        )
      )}
    </View>
  );
}
