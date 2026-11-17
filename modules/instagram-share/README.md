# instagram-share

Opens Instagram's Story or Reel editor with a video, through Meta's documented share intents (Android)
and URL schemes with the pasteboard (iOS). An Expo module (three calls need none of Nitro's C++), on
Android and iOS. `src/challenges/shared-clip.ts` is its one caller: the replay's share menu.

| File                                      | Does                                                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/instagram-share.ts`                  | the package entry: `isInstalled()`, `shareToStory(uri, options)`, `shareToReel(uri, options)`; each share resolves to a result |
| `android/…/InstagramShareModule.kt`       | `ADD_TO_STORY` / `ADD_TO_REEL` intents for `com.instagram.android`, started for a result as Meta's samples are                 |
| `android/…/InstagramShareFileProvider.kt` | our own `FileProvider` (`${applicationId}.instagramshare`): copies in `cache/shared/`, takes in the files folder               |
| `android/src/main/AndroidManifest.xml`    | the provider and `<queries>` for Instagram (Android 11+ hides other apps); merged into the app at prebuild                     |
| `ios/InstagramShareModule.swift`          | the video (and a sticker) on the pasteboard for 5 minutes, then `instagram-stories://` or `instagram-reels://`                 |

A share resolves to `opened` (the editor is up; whether the user posts is never reported), `not-installed`
or `failed`; the caller then opens the system share sheet with the same file. Instagram takes Stories up
to 20 s and Reels of 3 to 60 s (H.264 or H.265, under 50 MB); the caller trims to fit.

Every share carries the Meta App ID (`appId`) of a Live Meta app, or Instagram shows "The app you shared
from doesn't currently support sharing". iOS needs `instagram-stories` and `instagram-reels` in
`LSApplicationQueriesSchemes` (`app.json`), or `canOpenURL` always says no. No new permissions or
entitlements. Rebuild the app after changing native code.

Sources: Meta's [Sharing to Stories](https://developers.facebook.com/documentation/instagram-platform/sharing-to-stories),
[Reels on Android](https://developers.facebook.com/documentation/android/sharing-to-reels-instagram),
[Reels on iOS](https://developers.facebook.com/documentation/ios/sharing-to-reels-instagram).
