import type { Directory } from 'expo-file-system';

/** Android keeps videos and traces out of cloud backup with its backup rules (`plugins/backup-rules.js`). */
export function keepOutOfBackup(_folder: Directory) {}
