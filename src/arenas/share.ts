import { Share } from 'react-native';

import { SERVER_URL } from '@/account/server';

export const shareArena = ({ name, code }: { name: string; code: string }) =>
  void Share.share({ message: `Join me in ${name}: ${SERVER_URL}/a/${code}` });
