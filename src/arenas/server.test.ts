import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { createActor, fromPromise, waitFor } from 'xstate';

import { DETAILS, INVITES, OVERVIEWS } from './__fixtures__/arenas';
import { inviteScreen, pageScreen, readDetail, readOverview } from './server';
import { call, Refused } from '@/account/call';
import { SessionGone } from '@/account/server';
import { sessionNow } from '@/account/store';
import { keepArenaRuns, leaveArena } from '@/challenges/library';

vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('@/account/call', () => ({
  call: vi.fn(),
  Refused: class extends Error {
    constructor(
      readonly status: number,
      message: string,
      readonly body: unknown = null,
    ) {
      super(message);
    }
  },
  thrown: vi.fn(),
  whyCallFailed: fromPromise(async () => 'failed'),
}));
vi.mock('@/account/server', () => ({ SessionGone: class extends Error {} }));
vi.mock('@/account/store', () => ({ sessionNow: vi.fn() }));
vi.mock('@/challenges/library', () => ({ keepArenaRuns: vi.fn(), leaveArena: vi.fn() }));

const [ladder] = OVERVIEWS.several.mine;
const overview = {
  ...OVERVIEWS.several,
  mine: [
    ...OVERVIEWS.several.mine,
    { ...ladder, id: 'judging', state: 'judging', day: null },
    { ...ladder, id: 'out', you: { status: 'out', today: null } },
  ],
};

let session = 'ann:1';
beforeEach(() => {
  vi.clearAllMocks();
  session = 'ann:1';
  vi.mocked(sessionNow).mockImplementation(() => session);
});

describe('reading arenas', () => {
  it('keeps a run for each arena you are still in, until its result', async () => {
    vi.mocked(call).mockResolvedValue(overview);
    await readOverview();
    expect(vi.mocked(keepArenaRuns).mock.calls[0][0].map(({ arenaId }) => arenaId)).toEqual([
      'ladder',
      'squats',
      'plank',
      'dips',
      'judging',
    ]);
  });

  it('writes nothing when the account changed while the answer was on its way', async () => {
    vi.mocked(call).mockImplementation(async () => {
      session = 'bob:2';
      return overview;
    });
    await expect(readOverview()).rejects.toBeInstanceOf(SessionGone);
    expect(keepArenaRuns).not.toHaveBeenCalled();
  });

  it('closes the local run when the arena says you are no longer in it', async () => {
    vi.mocked(call).mockRejectedValue(new Refused(404, 'no such arena'));
    await expect(readDetail('ladder')).rejects.toBeInstanceOf(Refused);
    expect(leaveArena).toHaveBeenCalledWith('ladder');
  });

  it('lets an older overview close other arenas but not one a newer read settled', async () => {
    let answerOverview: (answer: unknown) => void = () => {};
    vi.mocked(call)
      .mockImplementationOnce(() => new Promise((resolve) => (answerOverview = resolve)))
      .mockResolvedValueOnce(DETAILS.due);
    const older = readOverview();
    await readDetail(DETAILS.due.id);
    answerOverview({ ...overview, mine: [] });
    await older;
    const [[, page], [, stale]] = vi.mocked(keepArenaRuns).mock.calls;
    expect([page?.(DETAILS.due.id), page?.('other')]).toEqual([true, false]);
    expect([stale?.(DETAILS.due.id), stale?.('other')]).toEqual([false, true]);
  });

  it('ignores an older arena read that answers after a newer overview', async () => {
    let answerDetail: (answer: unknown) => void = () => {};
    vi.mocked(call)
      .mockImplementationOnce(() => new Promise((resolve) => (answerDetail = resolve)))
      .mockResolvedValueOnce(overview);
    const older = readDetail(DETAILS.due.id);
    await readOverview();
    answerDetail(DETAILS.due);
    await older;
    expect(keepArenaRuns).toHaveBeenCalledTimes(1);
  });
});

describe('leaving an arena', () => {
  it('keeps the run a newer read found when the answer to an older leave comes late', async () => {
    let answerLeave: (answer: unknown) => void = () => {};
    vi.mocked(call)
      .mockResolvedValueOnce(DETAILS.due)
      .mockImplementationOnce(() => new Promise((resolve) => (answerLeave = resolve)))
      .mockResolvedValueOnce(DETAILS.due);
    const actor = createActor(pageScreen, {
      input: { key: DETAILS.due.id, screen: () => () => {} },
    }).start();
    await waitFor(actor, (state) => state.matches('shown'));
    actor.send({ type: 'act', command: 'leave' });
    await readDetail(DETAILS.due.id);
    answerLeave(null);
    await waitFor(actor, (state) => state.matches('done'));
    expect(keepArenaRuns).toHaveBeenCalledTimes(2);
    expect(leaveArena).not.toHaveBeenCalled();
    actor.stop();
  });
});

describe('joining an arena', () => {
  it('opens Join again once a reload shows the arena still has room', async () => {
    vi.mocked(call)
      .mockResolvedValueOnce(INVITES.invite)
      .mockRejectedValueOnce(new Refused(409, 'refused', { problem: 'full' }))
      .mockResolvedValueOnce(INVITES.invite);
    const actor = createActor(inviteScreen, {
      input: { key: 'code', screen: () => () => {} },
    }).start();
    await waitFor(actor, (state) => state.matches('shown'));
    actor.send({ type: 'act', command: 'join' });
    await waitFor(actor, (state) => state.matches('shown'));
    expect(actor.getSnapshot().context.refused).toBe('full');
    actor.send({ type: 'retry' });
    await waitFor(actor, (state) => state.matches('shown'));
    expect(actor.getSnapshot().context.refused).toBeNull();
    actor.stop();
  });
});
