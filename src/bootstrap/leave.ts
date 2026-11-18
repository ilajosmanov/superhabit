import { createContext, useContext } from 'react';

import type { Account } from '@/storage/account';

/**
 * Leaving the account, from Profile. `deleted`: the server deleted it, or it was only on this
 * phone; startup clears the phone back to the placeholder. `replace`: another Google account signed in
 * over this one's data and you chose Sign in; startup clears it and keeps the new account.
 */
export const Leave = createContext<{
  deleted: () => void;
  replace: (next: Account) => void;
}>({ deleted: () => {}, replace: () => {} });

/** Profile's Delete account, and the sign-in card's Sign in over another account's data. */
export const useLeave = () => useContext(Leave);
