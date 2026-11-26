import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';

import { at } from '../__fixtures__/arenas';
import { anonymously, ann, call, signIn } from '../__fixtures__/worker';

const league = z.enum(['bronze', 'silver', 'gold']);
const row = z.object({
  rank: z.number(),
  you: z.boolean(),
  name: z.string().nullable(),
  image: z.string().nullable(),
  points: z.number(),
  league,
  move: z.enum(['up', 'stay', 'down']),
});
const boardSchema = z.object({
  week: z.string(),
  endsAt: z.number(),
  league,
  visible: z.boolean().nullable(),
  rows: z.array(row),
  others: z.array(z.object({ league, size: z.number(), rows: z.array(row) })),
  zone: z.number(),
  last: z.object({ week: z.string(), league, rank: z.number(), points: z.number() }).nullable(),
  rates: z.array(z.object({ exercise: z.string(), per: z.string(), points: z.number() })),
  bonus: z.object({ perDay: z.number(), days: z.number() }),
});

describe('retired league', () => {
  afterEach(() => void vi.useRealTimers());

  it('answers store builds that still have the League tab with a board of only the caller, and takes their visibility choice', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-03T12:00:00Z');
    const cookie = await signIn(ann);
    const board = async () => {
      const answered = await call('/leaderboard', { headers: { cookie }, phoneDate: null });
      expect(answered.status).toBe(200);
      return boardSchema.parse(await answered.json());
    };
    const first = await board();
    expect(first).toMatchObject({
      week: '2026-11-30',
      endsAt: Date.parse('2026-12-07T00:00:00Z'),
      league: 'bronze',
      visible: false,
      rows: [{ rank: 1, you: true, name: ann.name, points: 0, move: 'stay' }],
      others: [],
      last: null,
    });
    expect(await board()).toEqual(first);

    const choosing = (body: object) =>
      call('/leaderboard/visibility', {
        method: 'PUT',
        phoneDate: null,
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await choosing({ visible: true })).status).toBe(204);
    expect((await choosing({ shown: true })).status).toBe(400);
    expect((await board()).visible).toBe(false);

    const anon = await anonymously();
    expect(
      (await call('/leaderboard', { headers: { cookie: anon }, phoneDate: null })).status,
    ).toBe(403);
  });
});
