import { describe, expect, it, vi } from 'vite-plus/test';

import { withCloud } from './with-cloud';

vi.mock('@/storage/account', () => ({ userId: () => 'local' }));
vi.mock('expo-file-system', () => ({}));

const cloudUri = (setId: string, take: number, type: string) =>
  `https://cloud/${setId}/${take}.${type}`;

describe('videos on this phone and in the cloud', () => {
  it('plays the phone copy when there is one, the cloud copy for a take the phone let go, in take order', () => {
    const local = new Map([
      ['s1', ['file:///v/s1-0.mp4', 'file:///v/s1-2.mp4']],
      ['s2', ['file:///v/s2-0.mp4']],
    ]);
    const cloud = [
      { setId: 's1', take: 0, type: 'mp4' },
      { setId: 's1', take: 1, type: 'mp4' },
      { setId: 's1', take: 2, type: 'mp4' },
      { setId: 's3', take: 0, type: 'mov' },
    ] as const;

    expect(withCloud(local, cloud, cloudUri)).toEqual(
      new Map([
        ['s1', ['file:///v/s1-0.mp4', 'https://cloud/s1/1.mp4', 'file:///v/s1-2.mp4']],
        ['s2', ['file:///v/s2-0.mp4']],
        ['s3', ['https://cloud/s3/0.mov']],
      ]),
    );
  });
});
