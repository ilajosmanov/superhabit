import { useLocalSearchParams, useRouter } from 'expo-router';

import { PaywallScreen } from '@/account/components/paywall-screen';
import { pro } from '@/account/store';
import { useLeave } from '@/bootstrap/leave';
import { useSnackbar } from '@/components/snackbar';
import type { PaywallFrom } from '@/components/usage';

const FROM: readonly PaywallFrom[] = ['arenas', 'builder', 'coach', 'freezes', 'profile', 'switch'];

export default function ProRoute() {
  const params = useLocalSearchParams<{ from?: string }>();
  const from = FROM.find((f) => f === params.from) ?? 'profile';
  const router = useRouter();
  const notice = useSnackbar();
  const leave = useLeave();
  return (
    <PaywallScreen
      from={from}
      onClose={() => router.back()}
      onReplace={leave.replace}
      onDone={() => {
        router.back();
        notice?.(
          from === 'switch' && pro()?.plan === 'yearly' ? "You're on yearly" : "You're on Pro",
        );
      }}
    />
  );
}
