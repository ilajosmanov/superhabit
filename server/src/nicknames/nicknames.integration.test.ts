import { describe, expect, it } from 'vite-plus/test';

import { nicknameCheck } from '@/arenas/contract';
import { nickname } from '../__fixtures__/arenas';
import { anonymously, call } from '../__fixtures__/worker';

const check = async (cookie: string, name: string) =>
  nicknameCheck.parse(
    await (
      await call(`/nickname/check?name=${encodeURIComponent(name)}`, { headers: { cookie } })
    ).json(),
  );

describe('nicknames', () => {
  it('keeps a name once, ignoring case, and offers free ideas when it is taken', async () => {
    const [first, second] = [await anonymously(), await anonymously()];
    expect(await check(first, 'Squat.Queen')).toEqual({ free: true, valid: true, ideas: [] });
    expect((await nickname(first, 'Squat.Queen')).status).toBe(204);

    const taken = await check(second, 'squat.queen');
    expect(taken).toMatchObject({ free: false, valid: true });
    expect(taken.ideas).toHaveLength(3);
    for (const idea of taken.ideas) {
      expect(await check(second, idea)).toMatchObject({ free: true, valid: true });
    }
    const clash = await nickname(second, 'SQUAT.QUEEN');
    expect(clash.status).toBe(409);
    expect(await clash.json()).toEqual({ problem: 'taken' });

    const again = await nickname(first, 'other.name');
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ problem: 'set' });
  });

  it('refuses names that are short, long, or start with a digit', async () => {
    const cookie = await anonymously();
    for (const name of ['ab', '1abc', 'a'.repeat(21), 'with space']) {
      expect(await check(cookie, name), name).toMatchObject({ valid: false, free: false });
      expect((await nickname(cookie, name)).status, name).toBe(400);
    }
  });
});
