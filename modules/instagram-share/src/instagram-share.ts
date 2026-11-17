import { requireNativeModule } from 'expo';

/**
 * `opened`: Instagram's editor is up with the video (whether the user posts is never reported back).
 * `not-installed`: no Instagram that takes the share. `failed`: the file could not be handed over.
 */
export type ShareResult = 'opened' | 'not-installed' | 'failed';

export type ShareOptions = {
  /** The Meta App ID Instagram checks the share against; without a Live app's ID it shows an error. */
  appId: string;
  /** A PNG or JPEG laid over the video as a sticker the user can move (`file://`). */
  stickerUri?: string;
};

const native = requireNativeModule<{
  isInstalled(): Promise<boolean>;
  shareToStory(uri: string, options: ShareOptions): Promise<ShareResult>;
  shareToReel(uri: string, options: ShareOptions): Promise<ShareResult>;
}>('InstagramShare');

/** Whether Instagram is on the phone (and, on iOS, takes our URL schemes). */
export const isInstalled = () => native.isInstalled().catch(() => false);

/** Opens Instagram's Story editor with the video at `uri` (`file://`, up to 20 s). */
export const shareToStory = (uri: string, options: ShareOptions) =>
  native.shareToStory(uri, options);

/** Opens Instagram's Reel editor with the video at `uri` (`file://`, 3 to 60 s). */
export const shareToReel = (uri: string, options: ShareOptions) => native.shareToReel(uri, options);
