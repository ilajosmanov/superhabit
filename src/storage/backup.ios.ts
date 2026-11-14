import type { Directory } from 'expo-file-system';
import { excludeFromBackup } from 'reprepgo-backup-exclusion';

/** iOS backs the app's documents up to iCloud: a folder of videos and traces stays out, as on Android. */
export function keepOutOfBackup(folder: Directory) {
  try {
    excludeFromBackup(folder.uri);
  } catch (error) {
    // Best effort: the set is still filmed and saved; the next folder made tries again.
    console.warn('[backup] could not keep a folder out of iCloud backup', error);
  }
}
