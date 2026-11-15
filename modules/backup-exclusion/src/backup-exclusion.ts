import { requireNativeModule } from 'expo';

const native = requireNativeModule<{ exclude(uri: string): void }>('BackupExclusion');

/** Keeps the file or folder at `uri` (a `file://` URI), and all a folder holds, out of iCloud backup. Throws when it can't. */
export const excludeFromBackup = (uri: string) => native.exclude(uri);
