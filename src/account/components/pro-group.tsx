import { useRouter } from 'expo-router';
import { Linking, Platform } from 'react-native';

import { PRO_PITCH, proStatus } from '@/account/pro-status';
import type { Pro } from '@/account/store';
import { SettingsGroup, SettingsRow } from '@/components/settings';
import { useToday } from '@/components/today';

export const STORE = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';

export function ProGroup({ pro }: { pro: Pro | null }) {
  const router = useRouter();
  const today = useToday();
  if (!pro)
    return (
      <SettingsGroup footer={PRO_PITCH}>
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
  const { value, note } = proStatus(pro, today, STORE);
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
