import { useRouter } from 'expo-router';
import { Linking, Platform } from 'react-native';

import type { Pro } from '@/account/store';
import { SettingsGroup, SettingsRow } from '@/components/settings';
import { useToday } from '@/components/today';
import { daysBetween, today as dayOf } from '@/lib/day';

export const STORE = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';

const dateWords = (iso: string) =>
  new Date(iso).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });

function words({ trial, until, renews }: Pro, today: string) {
  if (!until) return { value: 'On Pro' };
  const date = dateWords(until);
  if (trial) {
    const left = Math.max(0, daysBetween(today, dayOf(new Date(until))));
    return {
      value:
        left === 0 ? 'Trial ends today' : `Trial · ${left} ${left === 1 ? 'day' : 'days'} left`,
      note: renews
        ? left === 0
          ? 'Your free trial ends today; then it renews unless you cancel.'
          : `Your free trial ends on ${date}; then it renews unless you cancel.`
        : left === 0
          ? 'Your free trial ends today, and Pro with it.'
          : `Your free trial ends on ${date}, and Pro with it.`,
    };
  }
  return {
    value: renews ? `Renews ${shortDate(until)}` : `Ends ${shortDate(until)}`,
    note: renews ? `Cancel any time in ${STORE}; Pro stays until then.` : 'Pro stays until then.',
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
          label={'RepRepGo Pro'}
          value={'See Pro'}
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
        label={'RepRepGo Pro'}
        value={value}
        trail={manage ? 'away' : undefined}
        onPress={manage ? () => void Linking.openURL(manage) : undefined}
      />
      {pro.plan === 'monthly' && (
        <SettingsRow
          icon="event_repeat"
          label={'Switch to yearly'}
          trail="open"
          onPress={() => router.push({ pathname: '/pro', params: { from: 'switch' } })}
        />
      )}
    </SettingsGroup>
  );
}
