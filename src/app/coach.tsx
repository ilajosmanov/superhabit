import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';

import { useAccount } from '@/account/account-live';
import { SignInCard } from '@/account/components/sign-in-card';
import { useLeave } from '@/bootstrap/leave';
import { CoachScreen, Locked } from '@/coach/components/coach-screen';
import { Screen } from '@/components/screen';
import { LOCAL_ID } from '@/storage/account';

export default function CoachRoute() {
  const { write } = useLocalSearchParams<{ write?: string }>();
  const { account, paid } = useAccount();
  const leave = useLeave();
  const router = useRouter();
  const navigation = useNavigation();
  if (!paid) return <Locked />;
  if (account.signedOut || account.id === LOCAL_ID) {
    return (
      <Screen title="Coach">
        <SignInCard signedOut={account.signedOut === true} onReplace={leave.replace} />
      </Screen>
    );
  }
  const show = (id: string) => {
    const state = navigation.getState();
    if (!state) return;
    const [tabs] = state.routes;
    const page = { name: 'challenge/[id]', params: { id } };
    navigation.dispatch(CommonActions.reset({ ...state, index: 1, routes: [tabs, page] }));
  };
  return (
    <CoachScreen
      write={write === 'yes'}
      onStarted={show}
      onOpen={(id) => router.push({ pathname: '/challenge/[id]', params: { id } })}
      onChange={(suggestion) => router.push({ pathname: '/build', params: { coach: suggestion } })}
    />
  );
}
