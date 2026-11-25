import { useRouter } from 'expo-router';
import { Linking, Platform } from 'react-native';
import { t } from 'i18next';

import type { Pro } from '@/account/store';
import { SettingsGroup, SettingsRow } from '@/components/settings';
import { useToday } from '@/components/today';
import { dateLocale, daysBetween, today as dayOf } from '@/lib/day';

export const store = () => t(`account:store.${Platform.OS === 'ios' ? 'ios' : 'android'}`);

const dateWords = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });

function words({ trial, until, renews }: Pro, today: string) {
  if (!until) return { value: t('account:profile.proValue.onPro') };
  const date = dateWords(until);
  if (trial) {
    const left = Math.max(0, daysBetween(today, dayOf(new Date(until))));
    return {
      value:
        left === 0
          ? t('account:profile.proValue.trialToday')
          : t('account:profile.proValue.trialLeft', { count: left }),
      note: renews
        ? left === 0
          ? t('account:proCard.trialRenewsToday')
          : t('account:proCard.trialRenewsOn', { date })
        : left === 0
          ? t('account:proCard.trialEndsTodayLine')
          : t('account:proCard.trialEndsOn', { date }),
    };
  }
  return {
    value: renews
      ? t('account:profile.proValue.renews', { date: shortDate(until) })
      : t('account:profile.proValue.ends', { date: shortDate(until) }),
    note: renews
      ? t('account:proCard.cancelNote', { store: store() })
      : t('account:proCard.staysNote'),
  };
}

export function ProGroup({ pro }: { pro: Pro | null }) {
  const router = useRouter();
  const today = useToday();
  if (!pro)
    return (
      <SettingsGroup>
        <SettingsRow
          icon="workspace_premium"
          label={t('account:profile.pro')}
          value={t('account:proCard.see')}
          lit
          trail="open"
          onPress={() => router.push({ pathname: '/pro', params: { from: 'profile' } })}
        />
      </SettingsGroup>
    );
  const { value, note } = words(pro, today);
  const { manage } = pro;
  return (
    <SettingsGroup footer={note}>
      <SettingsRow
        icon="workspace_premium"
        label={t('account:profile.pro')}
        value={value}
        trail={manage ? 'away' : undefined}
        onPress={manage ? () => void Linking.openURL(manage) : undefined}
      />
      {pro.plan === 'monthly' && (
        <SettingsRow
          icon="event_repeat"
          label={t('account:proCard.switch')}
          trail="open"
          onPress={() => router.push({ pathname: '/pro', params: { from: 'switch' } })}
        />
      )}
    </SettingsGroup>
  );
}
