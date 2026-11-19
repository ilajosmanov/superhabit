import { createContext, useContext } from 'react';

import type { Account } from '@/storage/account';

export const Leave = createContext<{
  deleted: () => void;
  replace: (next: Account) => void;
}>({ deleted: () => {}, replace: () => {} });

export const useLeave = () => useContext(Leave);
