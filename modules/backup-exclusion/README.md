# backup-exclusion

Keeps a file or folder out of iCloud and computer backups on iOS, which back up the app's documents by
default. Videos and traces would fill the user's iCloud; Android keeps them out of cloud backup with its
backup rules (`plugins/backup-rules.js`), so this is iOS only. An Expo module (one call needs none of
Nitro's C++). `src/storage/backup.ios.ts` is its one caller; `backup.ts` beside it does nothing on Android.

| File                              | Does                                                 |
| --------------------------------- | ---------------------------------------------------- |
| `src/backup-exclusion.ts`         | the package entry: `excludeFromBackup(uri)`          |
| `ios/BackupExclusionModule.swift` | sets the URL's `isExcludedFromBackup` resource value |

Marking a folder covers what it holds, including files added later, and a rename keeps the mark.
Rebuild the app after changing native code (`vp run ios --device`).
