import type { Directory } from 'expo-file-system';
import { excludeFromBackup } from 'reprepgo-backup-exclusion';
import { warn } from '@/lib/log';

export function keepOutOfBackup(folder: Directory) {
  try {
    excludeFromBackup(folder.uri);
  } catch (error) {
    warn('backup', 'could not keep a folder out of iCloud backup', error);
  }
}
