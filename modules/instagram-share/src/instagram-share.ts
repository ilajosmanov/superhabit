import { requireNativeModule } from 'expo';

export type ShareResult = 'opened' | 'not-installed' | 'failed';

export type ShareOptions = {
  appId: string;
  stickerUri?: string;
};

const native = requireNativeModule<{
  isInstalled(): Promise<boolean>;
  shareToStory(uri: string, options: ShareOptions): Promise<ShareResult>;
  shareToReel(uri: string, options: ShareOptions): Promise<ShareResult>;
}>('InstagramShare');

export const isInstalled = () => native.isInstalled().catch(() => false);

export const shareToStory = (uri: string, options: ShareOptions) =>
  native.shareToStory(uri, options);

export const shareToReel = (uri: string, options: ShareOptions) => native.shareToReel(uri, options);
