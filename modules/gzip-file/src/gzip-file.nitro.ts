import type { HybridObject } from 'react-native-nitro-modules';

export interface GzipFile extends HybridObject<{ android: 'kotlin'; ios: 'swift' }> {
  write(bytes: ArrayBuffer, uri: string): Promise<void>;
}
