import { createContext, useContext } from 'react';

export const LeftOpen = createContext<string | null>(null);

export const useLeftOpen = () => useContext(LeftOpen);
