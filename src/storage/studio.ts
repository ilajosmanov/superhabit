import { useDrizzleStudio } from 'expo-drizzle-studio-plugin';

import { sqliteConnection } from './database';

export const useStudio = () => useDrizzleStudio(sqliteConnection().$client);
