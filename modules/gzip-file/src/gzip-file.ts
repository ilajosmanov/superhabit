import { NitroModules } from 'react-native-nitro-modules';

import type { GzipFile } from './gzip-file.nitro';

export const writeGzip = (bytes: ArrayBuffer, uri: string) =>
  NitroModules.createHybridObject<GzipFile>('GzipFile').write(bytes, uri);
