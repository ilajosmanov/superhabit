import { requireNativeModule } from 'expo';

const native = requireNativeModule<{ exclude(uri: string): void }>('BackupExclusion');

export const excludeFromBackup = (uri: string) => native.exclude(uri);
