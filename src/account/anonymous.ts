import { authClient, cookieTurn } from './auth-client';
import { accountOf, keepSignIn } from './store';
import { account, LOCAL_ID } from '@/storage/account';

async function signInAnonymously() {
  const { data, error } = await authClient.signIn.anonymous();
  if (error || !data) throw new Error(error?.message ?? 'no session');
  return data.user;
}

export const becomeAnonymous = (mayMoveFiles = () => true) =>
  cookieTurn(async () => {
    if (account()?.id !== LOCAL_ID) return;
    const { data, error } = await authClient.getSession();
    if (error) throw new Error(error.message ?? 'session unknown');
    const user = data?.user ?? (await signInAnonymously());
    if (mayMoveFiles()) await keepSignIn(accountOf(user));
  });
