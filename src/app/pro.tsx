import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { PaywallScreen } from '@/account/components/paywall-screen';
import { pro } from '@/account/store';
import { useSnackbar } from '@/components/snackbar';
import type { PaywallFrom } from '@/components/usage';

const FROM: readonly PaywallFrom[] = ['builder', 'freezes', 'profile', 'switch'];

export default function ProRoute() {
  const params = useLocalSearchParams<{ from?: string }>();
  const from = FROM.find((f) => f === params.from) ?? 'profile';
  const router = useRouter();
  const notice = useSnackbar();
  const { t } = useTranslation();
  return (
    <PaywallScreen
      from={from}
      onClose={() => router.back()}
      onDone={() => {
        router.back();
        notice?.(
          from === 'switch' && pro()?.plan === 'yearly' ? t('pro.onYearly') : t('pro.onPro'),
        );
      }}
    />
  );
}
