import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { createActor, fromPromise, waitFor } from 'xstate';

import { nickname } from './nickname';
import { checkNickname, setNickname } from './server';
import { Refused } from '@/account/call';

vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('expo-network', () => ({ addNetworkStateListener: () => ({ remove() {} }) }));
vi.mock('@/account/call', () => ({
  Refused: class extends Error {
    constructor(
      readonly status: number,
      message: string,
      readonly body: unknown = null,
    ) {
      super(message);
    }
  },
  thrown: ({ event }: { event: object }) => ('error' in event ? event.error : null),
  whyCallFailed: fromPromise(async () => 'failed'),
}));
vi.mock('./server', () => ({ checkNickname: vi.fn(), setNickname: vi.fn() }));

const refused = (status: number, body: object) => new Refused(status, 'refused', body);

function pick(name: string) {
  const onDone = vi.fn();
  const actor = createActor(nickname, { input: { onDone } }).start();
  actor.send({ type: 'type', name });
  return { actor, onDone };
}

async function confirm(name: string) {
  const picked = pick(name);
  await waitFor(picked.actor, (state) => state.context.check !== null);
  picked.actor.send({ type: 'next' });
  picked.actor.send({ type: 'save' });
  return picked;
}

beforeEach(() => {
  vi.mocked(checkNickname).mockReset().mockResolvedValue({ free: true, ideas: [] });
  vi.mocked(setNickname).mockReset().mockResolvedValue(null);
});

describe('picking a nickname', () => {
  it('asks the server only about a name of the right shape', async () => {
    const { actor } = pick('1ann');
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(checkNickname).not.toHaveBeenCalled();
    expect(actor.getSnapshot().matches('editing')).toBe(true);
  });

  it('counts a name already set on this account as done', async () => {
    vi.mocked(setNickname).mockRejectedValueOnce(refused(409, { problem: 'set' }));
    const { actor, onDone } = await confirm('ann_lifts');
    await waitFor(actor, (state) => state.matches('done'));
    expect(onDone).toHaveBeenCalledWith('ann_lifts');
  });

  it('checks again with ideas when someone took the name first', async () => {
    vi.mocked(setNickname).mockRejectedValueOnce(refused(409, { problem: 'taken' }));
    vi.mocked(checkNickname)
      .mockResolvedValueOnce({ free: true, ideas: [] })
      .mockResolvedValueOnce({ free: false, ideas: ['ann_lifts2'] });
    const { actor, onDone } = await confirm('ann_lifts');
    await waitFor(
      actor,
      (state) => state.matches('editing') && state.context.check?.free === false,
    );
    expect(actor.getSnapshot().context.check?.ideas).toEqual(['ann_lifts2']);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('keeps the refusal of an account that is not signed in, instead of a failed request', async () => {
    vi.mocked(setNickname).mockRejectedValueOnce(refused(403, { problem: 'signIn' }));
    const { actor, onDone } = await confirm('ann_lifts');
    await waitFor(actor, (state) => state.matches('editing'));
    expect(actor.getSnapshot().context).toMatchObject({
      refused: { problem: 'signIn' },
      failed: null,
    });
    expect(onDone).not.toHaveBeenCalled();
  });
});
