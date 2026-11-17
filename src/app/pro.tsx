import { useLocalSearchParams, useRouter } from 'expo-router';

import { PaywallScreen, type PaywallFrom } from '@/account/components/paywall-screen';
import { useSnackbar } from '@/components/snackbar';

const FROM: readonly PaywallFrom[] = ['builder', 'freezes', 'profile'];

/** Pro's paywall, `?from=builder|freezes|profile`; once on Pro it closes onto what you reached for. */
export default function ProRoute() {
  const params = useLocalSearchParams<{ from?: string }>();
  const from = FROM.find((f) => f === params.from) ?? 'profile';
  const router = useRouter();
  const notice = useSnackbar();
  return (
    <PaywallScreen
      from={from}
      onClose={() => router.back()}
      onDone={() => {
        router.back();
        notice?.("You're on Pro");
      }}
    />
  );
}
