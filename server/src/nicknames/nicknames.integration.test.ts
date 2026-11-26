import { describe, expect, it } from 'vite-plus/test';

import { nicknameCheck } from '@/arenas/contract';
import { nickname } from '../__fixtures__/arenas';
import { anonymously, call, someone } from '../__fixtures__/worker';

const checking = (cookie: string, name: string) =>
  call(`/nickname/check?name=${encodeURIComponent(name)}`, { headers: { cookie } });
const check = async (cookie: string, name: string) =>
  nicknameCheck.parse(await (await checking(cookie, name)).json());

describe('nicknames', () => {
  it('keeps a name once, ignoring case, and offers free ideas when it is taken', async () => {
    const [first, second] = [(await someone()).cookie, (await someone()).cookie];
    expect(await check(first, 'Squat.Queen')).toEqual({ free: true, ideas: [] });
    expect((await nickname(first, 'Squat.Queen')).status).toBe(204);

    const taken = await check(second, 'squat.queen');
    expect(taken.free).toBe(false);
    expect(taken.ideas).toHaveLength(3);
    for (const idea of taken.ideas) expect((await check(second, idea)).free).toBe(true);
    const clash = await nickname(second, 'SQUAT.QUEEN');
    expect([clash.status, await clash.json()]).toEqual([409, { problem: 'taken' }]);

    const again = await nickname(first, 'other.name');
    expect([again.status, await again.json()]).toEqual([409, { problem: 'set' }]);
  });

  it('refuses names that are short, long, or start with a digit', async () => {
    const { cookie } = await someone();
    for (const name of ['ab', '1abc', 'a'.repeat(21), 'with space']) {
      expect((await checking(cookie, name)).status, name).toBe(400);
      expect((await nickname(cookie, name)).status, name).toBe(400);
    }
  });

  it('asks an anonymous account to sign in before it checks or takes a name', async () => {
    const cookie = await anonymously();
    for (const answered of [
      await checking(cookie, 'anon.name'),
      await nickname(cookie, 'anon.name'),
    ]) {
      expect([answered.status, await answered.json()]).toEqual([403, { problem: 'signIn' }]);
    }
  });
});
