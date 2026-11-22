import { describe, expect, it, vi } from 'vite-plus/test';

import { cloudUri, NoRoom, shareableCopy, takeNumber } from './cloud-video';

const fake = vi.hoisted(() => {
  const copies: { uri: string; exists: boolean; delete: () => void }[] = [];
  return {
    download: vi.fn(async (_url: string, to: { uri: string }, _options: object) => to),
    free: 8 * 1024 ** 3,
    copies,
  };
});
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('./server', () => ({ SERVER_URL: 'https://reprepgo.test' }));
vi.mock('./auth-client', () => ({ cookieNow: () => 'session=1' }));
vi.mock('expo-file-system', () => ({
  File: { downloadFileAsync: fake.download },
  Paths: {
    get availableDiskSpace() {
      return fake.free;
    },
  },
}));
vi.mock('@/storage/set-files', () => ({
  freshSharedVideo: (type: string) => {
    const copy = {
      uri: `file:///cache/shared/reprepgo-1.${type}`,
      exists: true,
      delete: () => void (copy.exists = false),
    };
    fake.copies.push(copy);
    return copy;
  },
}));

describe('a backed-up take played from the cloud', () => {
  it('keeps the take number it was filmed under, so its pose trace lines up', () => {
    expect(takeNumber(cloudUri('3ede0bab-1', 2, 'mov'))).toBe(2);
  });
});

describe('a backed-up take shared from a phone without it', () => {
  it('downloads it under the type it was filmed in, whatever this phone films', async () => {
    expect(await shareableCopy(cloudUri('s1', 0, 'mp4'))).toBe(
      'file:///cache/shared/reprepgo-1.mp4',
    );
    expect(await shareableCopy(cloudUri('s2', 1, 'mov'))).toBe(
      'file:///cache/shared/reprepgo-1.mov',
    );
    expect(fake.download).toHaveBeenLastCalledWith(
      'https://reprepgo.test/videos/s2/1.mov',
      expect.anything(),
      { headers: { cookie: 'session=1' } },
    );
    expect(await shareableCopy('file:///videos/s3-0.mp4')).toBe('file:///videos/s3-0.mp4');
  });
});

describe('a backed-up take that will not download', () => {
  it('says the phone is out of space when the download filled it, and drops the part it got', async () => {
    fake.download.mockImplementationOnce(async () => {
      fake.free = 4096;
      throw new Error('write failed: ENOSPC (No space left on device)');
    });
    await expect(shareableCopy(cloudUri('s1', 0, 'mp4'))).rejects.toBeInstanceOf(NoRoom);
    expect(fake.copies.at(-1)?.exists).toBe(false);
  });

  it('passes on any other failure as it came, with room to spare', async () => {
    fake.free = 8 * 1024 ** 3;
    const offline = new Error('Unable to resolve host');
    fake.download.mockRejectedValueOnce(offline);
    await expect(shareableCopy(cloudUri('s1', 0, 'mp4'))).rejects.toBe(offline);
  });
});
