import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { sweepSharedClips, takeOf } from './set-files';

// The cache folder, as a set of file uris.
const { cache } = vi.hoisted(() => ({ cache: new Set<string>() }));
vi.mock('expo-file-system', () => {
  class Directory {
    readonly uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    get name() {
      return this.uri.split('/').pop() ?? '';
    }
    get exists() {
      return [...cache].some((uri) => uri === this.uri || uri.startsWith(`${this.uri}/`));
    }
    list(): Directory[] {
      return [...cache].filter((uri) => uri.startsWith(`${this.uri}/`)).map((uri) => new File(uri));
    }
  }
  class File extends Directory {
    delete() {
      cache.delete(this.uri);
    }
  }
  return { Paths: { cache: { uri: 'file:///cache' } }, Directory, File };
});
vi.mock('./account', () => ({ userId: () => 'local' }));
vi.mock('./backup', () => ({ keepOutOfBackup: () => {} }));

const NOW = Date.UTC(2026, 10, 17, 12);
const HOUR = 60 * 60 * 1000;
const clip = (madeAt: number) => `file:///cache/shared/reprepgo-${madeAt}.mp4`;

afterEach(() => cache.clear());

describe('clips made to share', () => {
  it('go once they are a day old, cancelled leftovers too; newer ones stay for apps that read late', () => {
    const old = clip(NOW - 25 * HOUR);
    const recent = clip(NOW - HOUR);
    cache.add(old).add(recent);
    sweepSharedClips(NOW);
    expect([...cache]).toEqual([recent]);
  });

  it('leaves files it did not name alone', () => {
    cache.add('file:///cache/shared/notes.txt');
    sweepSharedClips(NOW);
    expect([...cache]).toEqual(['file:///cache/shared/notes.txt']);
  });
});

describe('a take file', () => {
  it('names its set and take, and nothing for other files', () => {
    expect(takeOf('file:///documents/local/videos/0b6c-a1-2.mov')).toEqual({
      setId: '0b6c-a1',
      take: 2,
    });
    expect(takeOf('file:///cache/shared/reprepgo-1.png')).toBeNull();
  });
});
