import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { createActor, fromPromise, waitFor } from 'xstate';
import { z } from 'zod';

import { card, detail, invite, overview } from './__fixtures__/arenas';
import {
  historyScreen,
  inviteScreen,
  newScreen,
  pageScreen,
  publicScreen,
  readDetail,
  readOverview,
  tabScreen,
  type Draft,
} from './server';
import type { ScreenEvents } from './server-machine';
import { call, Refused } from '@/account/call';
import { SessionGone } from '@/account/server';
import { sessionNow } from '@/account/store';
import { keepArenaRuns, leaveArena } from '@/challenges/library';

vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
type Reach = (state: { isInternetReachable: boolean | null }) => void;
const network = vi.hoisted(() => {
  const heard: Reach[] = [];
  return { heard, why: 'failed' };
});
vi.mock('expo-network', () => ({
  addNetworkStateListener: (listener: Reach) => {
    network.heard.push(listener);
    return { remove: () => network.heard.splice(network.heard.indexOf(listener), 1) };
  },
}));
vi.mock('expo', () => ({
  uuid: { v4: () => crypto.randomUUID(), v5: (name: string, form: string) => `${form}/${name}` },
}));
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
  whyCallFailed: fromPromise(async () => network.why),
}));
vi.mock('@/account/server', () => ({ SessionGone: class extends Error {} }));
const crossing = vi.hoisted(() => ({ crossed: false }));
vi.mock('@/account/store', () => ({ sessionNow: vi.fn(), cookieCrossed: () => crossing.crossed }));
vi.mock('@/challenges/library', () => ({ keepArenaRuns: vi.fn(), leaveArena: vi.fn() }));
const kept = vi.hoisted(() => ({ signedOut: false, anonymous: false }));
vi.mock('@/storage/account', () => ({ account: () => kept }));
const answers = vi.hoisted(() => new Map<string, unknown>());
const saved = vi.hoisted(() => {
  const by: string[] = [];
  return { who: (): string => 'ann:1', by };
});
vi.mock('./store', () => ({
  savedAnswer: (screen: string) => answers.get(screen) ?? null,
  saveAnswer: (screen: string, value: unknown) => {
    saved.by.push(saved.who());
    return value === null ? answers.delete(screen) : answers.set(screen, value);
  },
}));

const several = overview({
  mine: [
    ...overview().mine,
    card({ id: 'judging', state: 'judging', day: null }),
    card({ id: 'out', you: { status: 'out', today: null } }),
  ],
});
const refused = (status: number, body: object) => new Refused(status, 'refused', body);
function inFront(focused = false) {
  const heard: Record<'focus' | 'blur', (() => void)[]> = { focus: [], blur: [] };
  const events: ScreenEvents = {
    addListener: (event, listener) => {
      heard[event].push(listener);
      return () => {};
    },
    isFocused: () => focused,
  };
  const tell = (event: 'focus' | 'blur') => heard[event].forEach((listener) => listener());
  return { events, focus: () => tell('focus'), blur: () => tell('blur') };
}
const screen = inFront().events;
const reads = (path: string) => vi.mocked(call).mock.calls.filter(([to]) => to === path).length;
const sent = (path: string) =>
  vi
    .mocked(call)
    .mock.calls.filter(([to, init]) => to === path && init?.method === 'POST')
    .map(([, init]) => init?.body);

let session = 'ann:1';
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(call).mockReset();
  session = 'ann:1';
  kept.signedOut = false;
  kept.anonymous = false;
  crossing.crossed = false;
  answers.clear();
  saved.by = [];
  saved.who = () => 'ann:1';
  network.why = 'failed';
  vi.mocked(sessionNow).mockImplementation(() => session);
});

describe('the last answer', () => {
  it('shows the last answer at once, then the fresh one, and keeps it when the refresh fails', async () => {
    vi.mocked(call).mockResolvedValue(overview());
    const first = createActor(tabScreen, { input: { key: '', screen } }).start();
    expect(first.getSnapshot().context.data).toBeNull();
    await waitFor(first, (state) => state.matches('shown'));
    first.stop();

    let answer!: (value: unknown) => void;
    vi.mocked(call).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const again = createActor(tabScreen, { input: { key: '', screen } }).start();
    expect(again.getSnapshot().context.data?.free).toBe(480);
    answer(overview({ free: 500 }));
    await waitFor(again, (state) => state.matches('shown'));
    expect(again.getSnapshot().context.data?.free).toBe(500);
    again.stop();

    vi.mocked(call).mockRejectedValue(new Error('offline'));
    const offline = createActor(tabScreen, { input: { key: '', screen } }).start();
    await waitFor(offline, (state) => state.matches('shown'));
    expect(offline.getSnapshot().context).toMatchObject({ data: { free: 500 }, problem: 'failed' });
    offline.stop();
  });

  it('gives the stake back at once when you cancel before the start, before the tab reads again', async () => {
    const waiting = detail({ id: 'dips', state: 'waiting', canCancel: true, stake: 50 });
    vi.mocked(call).mockResolvedValueOnce(overview()).mockResolvedValueOnce(waiting);
    await readOverview();
    const page = createActor(pageScreen, { input: { key: 'dips', screen } }).start();
    await waitFor(page, (state) => state.matches('shown'));
    vi.mocked(call).mockResolvedValueOnce(null);
    page.send({ type: 'act', command: 'cancel' });
    await waitFor(page, (state) => state.matches('done'));
    vi.mocked(call).mockReturnValue(new Promise(() => {}));
    const tab = createActor(tabScreen, { input: { key: '', screen } }).start();
    expect(tab.getSnapshot().context.data).toMatchObject({ free: 530, reserved: 110 });
    expect(tab.getSnapshot().context.data?.mine.map(({ id }) => id)).not.toContain('dips');
    tab.stop();
    page.stop();
  });

  it('never shows a saved roster or history once signed out, or to a reader without Google', async () => {
    vi.mocked(call)
      .mockResolvedValueOnce(detail())
      .mockResolvedValueOnce({
        totals: { count: 1, lasted: 7, karma: 20 },
        rows: [],
      });
    await readDetail('ladder');
    const history = createActor(historyScreen, { input: { key: '', screen } }).start();
    await waitFor(history, (state) => state.matches('shown'));
    history.stop();
    vi.mocked(call).mockReturnValue(new Promise(() => {}));
    const shown = () =>
      [
        createActor(pageScreen, { input: { key: 'ladder', screen } }),
        createActor(historyScreen, { input: { key: '', screen } }),
      ].map((actor) => actor.getSnapshot().context.data !== null);
    expect(shown()).toEqual([true, true]);
    kept.signedOut = true;
    expect(shown()).toEqual([false, false]);
    kept.signedOut = false;
    kept.anonymous = true;
    expect(shown()).toEqual([false, false]);
    kept.anonymous = false;
    crossing.crossed = true;
    expect(shown()).toEqual([false, false]);
  });

  it('does not bring back a page a leave cleared when an older read answers after it', async () => {
    let answerRead: (answer: unknown) => void = () => {};
    vi.mocked(call).mockResolvedValueOnce(detail({ state: 'waiting', day: null }));
    const page = createActor(pageScreen, { input: { key: 'ladder', screen } }).start();
    await waitFor(page, (state) => state.matches('shown'));
    vi.mocked(call)
      .mockImplementationOnce(() => new Promise((resolve) => (answerRead = resolve)))
      .mockResolvedValueOnce(null);
    const older = readDetail('ladder');
    page.send({ type: 'act', command: 'leave' });
    await waitFor(page, (state) => state.matches('done'));
    answerRead(detail({ state: 'waiting', day: null }));
    await older;
    page.stop();
    vi.mocked(call).mockReturnValue(new Promise(() => {}));
    const again = createActor(pageScreen, { input: { key: 'ladder', screen } });
    expect(again.getSnapshot().context.data).toBeNull();
  });

  it('forgets an arena page that is gone', async () => {
    vi.mocked(call).mockResolvedValue(detail());
    await readDetail('ladder');
    vi.mocked(call).mockRejectedValue(refused(404, { problem: 'gone' }));
    await expect(readDetail('ladder')).rejects.toThrow();
    const page = createActor(pageScreen, { input: { key: 'ladder', screen } });
    expect(page.getSnapshot().context.data).toBeNull();
  });
});

describe('reading arenas', () => {
  it('keeps a run for each arena you are still in, and offers no workout once judging starts', async () => {
    vi.mocked(call).mockResolvedValue(several);
    await readOverview();
    expect(vi.mocked(keepArenaRuns).mock.calls[0][0].map(({ arenaId }) => arenaId)).toEqual([
      'ladder',
      'squats',
      'plank',
      'dips',
    ]);
  });

  it('writes nothing when the account changed while the answer was on its way', async () => {
    vi.mocked(call).mockImplementation(async () => {
      session = 'bob:2';
      return several;
    });
    await expect(readOverview()).rejects.toBeInstanceOf(SessionGone);
    expect(keepArenaRuns).not.toHaveBeenCalled();
  });

  it('never writes an answer into the account that took over, or one signed out, after it arrived', async () => {
    const written: string[] = [];
    const who = () => (kept.signedOut ? 'signed out' : crossing.crossed ? 'crossed' : session);
    const note = () => void written.push(who());
    saved.who = who;
    vi.mocked(keepArenaRuns).mockImplementation(note);
    vi.mocked(leaveArena).mockImplementation(note);
    const reads: [() => Promise<unknown>, () => Promise<unknown>][] = [
      [readOverview, async () => several],
      [() => readDetail('ladder'), async () => detail()],
      [() => readDetail('ladder'), () => Promise.reject(refused(404, { problem: 'gone' }))],
    ];
    const changes = [
      () => void (session = 'bob:2'),
      () => void (kept.signedOut = true),
      () => void (crossing.crossed = true),
    ];
    for (const [read, answer] of reads) {
      for (const change of changes) {
        for (let ticks = 0; ticks < 12; ticks++) {
          session = 'ann:1';
          kept.signedOut = false;
          crossing.crossed = false;
          vi.mocked(call).mockImplementationOnce(() => {
            let later = Promise.resolve();
            for (let tick = 0; tick < ticks; tick++) later = later.then(() => {});
            void later.then(change);
            return answer();
          });
          await read().catch(() => {});
        }
      }
    }
    expect(written.length).toBeGreaterThan(0);
    expect(saved.by.length).toBeGreaterThan(0);
    expect([...written, ...saved.by].filter((who) => who !== 'ann:1')).toEqual([]);
  });

  it('asks nothing and keeps nothing while the account is signed out, whoever holds the cookie', async () => {
    kept.signedOut = true;
    vi.mocked(call).mockRejectedValue(refused(404, { problem: 'gone' }));
    await expect(readDetail('ladder')).rejects.toBeInstanceOf(SessionGone);
    expect(call).not.toHaveBeenCalled();
    expect(leaveArena).not.toHaveBeenCalled();
  });

  it('closes the local run and leaves the page when the arena says you are no longer in it', async () => {
    vi.mocked(call).mockRejectedValue(refused(404, { problem: 'gone' }));
    const onGone = vi.fn();
    const actor = createActor(pageScreen, { input: { key: 'ladder', screen, onGone } }).start();
    await waitFor(actor, (state) => state.matches('gone'));
    expect(leaveArena).toHaveBeenCalledWith('ladder');
    expect(onGone).toHaveBeenCalled();
    actor.stop();
  });

  it('lets an older overview close other arenas but not one a newer read settled', async () => {
    let answerOverview: (answer: unknown) => void = () => {};
    vi.mocked(call)
      .mockImplementationOnce(() => new Promise((resolve) => (answerOverview = resolve)))
      .mockResolvedValueOnce(detail());
    const older = readOverview();
    await readDetail('ladder');
    answerOverview({ ...several, mine: [] });
    await older;
    const [[, page], [, stale]] = vi.mocked(keepArenaRuns).mock.calls;
    expect([page?.('ladder'), page?.('other')]).toEqual([true, false]);
    expect([stale?.('ladder'), stale?.('other')]).toEqual([false, true]);
  });

  it('ignores an older arena read that answers after a newer overview', async () => {
    let answerDetail: (answer: unknown) => void = () => {};
    vi.mocked(call)
      .mockImplementationOnce(() => new Promise((resolve) => (answerDetail = resolve)))
      .mockResolvedValueOnce(several);
    const older = readDetail('ladder');
    await readOverview();
    answerDetail(detail());
    await older;
    expect(keepArenaRuns).toHaveBeenCalledTimes(1);
  });
});

describe('leaving an arena', () => {
  const page = () => {
    const actor = createActor(pageScreen, { input: { key: 'ladder', screen } }).start();
    return { actor, shown: waitFor(actor, (state) => state.matches('shown')) };
  };

  it('asks for the stake back only while the arena waits for its start', async () => {
    vi.mocked(call)
      .mockResolvedValueOnce(detail({ state: 'waiting', day: null }))
      .mockResolvedValueOnce(null);
    const { actor, shown } = page();
    await shown;
    actor.send({ type: 'act', command: 'leave' });
    await waitFor(actor, (state) => state.matches('done'));
    expect(sent('/arenas/ladder/leave')).toEqual([{ refund: true }]);
    expect(leaveArena).toHaveBeenCalledWith('ladder');
  });

  it('after a refusal because it started, reloads and leaves again without the stake', async () => {
    vi.mocked(call)
      .mockResolvedValueOnce(detail({ state: 'waiting', day: null }))
      .mockRejectedValueOnce(refused(409, { problem: 'started' }))
      .mockResolvedValueOnce(detail({ state: 'running', day: 1 }))
      .mockResolvedValueOnce(null);
    const { actor, shown } = page();
    await shown;
    actor.send({ type: 'act', command: 'leave' });
    await waitFor(actor, (state) => state.matches('shown') && state.context.data?.day === 1);
    expect(actor.getSnapshot().context.refused).toEqual({ problem: 'started' });
    expect(leaveArena).not.toHaveBeenCalled();
    actor.send({ type: 'act', command: 'leave' });
    await waitFor(actor, (state) => state.matches('done'));
    expect(sent('/arenas/ladder/leave')).toEqual([{ refund: true }, { refund: false }]);
  });

  it('reloads the page after a refused cancel', async () => {
    vi.mocked(call)
      .mockResolvedValueOnce(detail({ state: 'waiting', canCancel: true }))
      .mockRejectedValueOnce(refused(409, { problem: 'started' }))
      .mockResolvedValueOnce(detail({ state: 'waiting', canCancel: false }));
    const { actor, shown } = page();
    await shown;
    actor.send({ type: 'act', command: 'cancel' });
    await waitFor(
      actor,
      (state) => state.matches('shown') && state.context.data?.canCancel === false,
    );
    expect(actor.getSnapshot().context.refused).toEqual({ problem: 'started' });
  });

  it('counts a leave answered as gone, the retry of one that went through, as left', async () => {
    vi.mocked(call)
      .mockResolvedValueOnce(detail({ state: 'waiting', day: null }))
      .mockRejectedValueOnce(refused(404, { problem: 'gone' }));
    const { actor, shown } = page();
    await shown;
    actor.send({ type: 'act', command: 'leave' });
    await waitFor(actor, (state) => state.matches('done'));
    expect(leaveArena).toHaveBeenCalledWith('ladder');
  });

  it('closes the run even when a read that overlapped the leave answered first', async () => {
    let answerLeave: (answer: unknown) => void = () => {};
    vi.mocked(call)
      .mockResolvedValueOnce(detail())
      .mockImplementationOnce(() => new Promise((resolve) => (answerLeave = resolve)))
      .mockResolvedValueOnce(detail());
    const { actor, shown } = page();
    await shown;
    actor.send({ type: 'act', command: 'leave' });
    await readDetail('ladder');
    answerLeave(null);
    await waitFor(actor, (state) => state.matches('done'));
    expect(leaveArena).toHaveBeenCalledWith('ladder');
    actor.stop();
  });
});

describe('publishing an arena', () => {
  const draft: Draft = {
    challengeId: 'picked',
    name: 'Push-up ladder',
    plan: [],
    days: 7,
    dailyTotal: false,
    endless: false,
    public: true,
    startsOn: '2026-12-01',
    stake: 20,
    size: 4,
  };
  const idOf = (body: unknown) => z.object({ id: z.string() }).parse(body).id;
  const ids = () => sent('/arenas').map(idOf);

  it('sends the same form again with the same id, so a lost answer never makes a second arena, and a changed form with a new one', async () => {
    vi.mocked(call).mockImplementation(async (path, init) => {
      if (path === '/arenas' && init?.method === 'POST') {
        if (ids().length <= 2) throw new TypeError('Network request failed');
        return detail({ id: idOf(init.body) });
      }
      return overview();
    });
    const actor = createActor(newScreen, { input: { key: '', screen } }).start();
    await waitFor(actor, (state) => state.matches('shown'));
    for (const command of [draft, { ...draft, stake: 25 }]) {
      actor.send({ type: 'act', command });
      await waitFor(actor, (state) => state.matches('shown') && state.context.failed !== null);
    }
    actor.send({ type: 'retry' });
    await waitFor(actor, (state) => state.matches('shown') && !state.context.pulled);
    actor.send({ type: 'act', command: draft });
    await waitFor(actor, (state) => state.matches('done'));
    const [first, changed, again] = ids();
    expect(again).toBe(first);
    expect(changed).not.toBe(first);

    const next = createActor(newScreen, { input: { key: '', screen } }).start();
    await waitFor(next, (state) => state.matches('shown'));
    next.send({ type: 'act', command: draft });
    await waitFor(next, (state) => state.matches('done'));
    expect(ids()[3]).not.toBe(first);
  });

  it('starts your run on the challenge you picked, and keeps that pick off the server', async () => {
    vi.mocked(call).mockImplementation(async (path, init) =>
      path === '/arenas' && init?.method === 'POST' ? detail({ id: idOf(init.body) }) : overview(),
    );
    const actor = createActor(newScreen, { input: { key: '', screen } }).start();
    await waitFor(actor, (state) => state.matches('shown'));
    actor.send({ type: 'act', command: draft });
    await waitFor(actor, (state) => state.matches('done'));
    expect(sent('/arenas')[0]).not.toHaveProperty('challengeId');
    expect(vi.mocked(keepArenaRuns).mock.calls.at(-1)?.[0]).toMatchObject([{ picked: 'picked' }]);
  });

  it('never lends the id of a form left after a failed publish to the next form', async () => {
    vi.mocked(call).mockImplementation(async (path, init) => {
      if (path === '/arenas' && init?.method === 'POST') {
        if (ids().length === 1) throw new TypeError('Network request failed');
        return detail({ id: idOf(init.body) });
      }
      return overview();
    });
    const first = createActor(newScreen, { input: { key: '', screen } }).start();
    await waitFor(first, (state) => state.matches('shown'));
    first.send({ type: 'act', command: draft });
    await waitFor(first, (state) => state.matches('shown') && state.context.failed !== null);
    first.stop();
    const other = createActor(newScreen, { input: { key: '', screen } }).start();
    await waitFor(other, (state) => state.matches('shown'));
    other.send({ type: 'act', command: { ...draft, name: 'Another arena', stake: 60, size: 2 } });
    await waitFor(other, (state) => state.matches('done'));
    const [lost, next] = ids();
    expect(next).not.toBe(lost);
  });
});

describe('a screen left open', () => {
  afterEach(() => vi.useRealTimers());

  it('reads again when the phone reaches a new day, not every minute', async () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 30, 23, 59, 30) });
    vi.mocked(call).mockResolvedValue(overview());
    const { events, focus } = inFront();
    const actor = createActor(tabScreen, { input: { key: '', screen: events } }).start();
    focus();
    await waitFor(actor, (state) => state.matches('shown'));
    const before = reads('/arenas');
    await vi.advanceTimersByTimeAsync(30_000);
    await waitFor(actor, (state) => state.matches('shown'));
    expect(reads('/arenas')).toBe(before + 1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reads('/arenas')).toBe(before + 1);
    actor.stop();
  });

  it('reads again at a new day on a screen that opened already in front', async () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 30, 23, 59, 30) });
    vi.mocked(call).mockResolvedValue(overview());
    const actor = createActor(tabScreen, { input: { key: '', screen: inFront(true).events } });
    actor.start();
    await waitFor(actor, (state) => state.matches('shown'));
    await vi.advanceTimersByTimeAsync(30_000);
    await waitFor(actor, (state) => state.matches('shown'));
    expect(reads('/arenas')).toBe(2);
    actor.stop();
  });

  it('reads once more when the day changed while a read was on its way', async () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 30, 23, 59, 0) });
    let answer: (read: unknown) => void = () => {};
    vi.mocked(call)
      .mockResolvedValueOnce(overview())
      .mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
      .mockResolvedValue(overview());
    const actor = createActor(tabScreen, { input: { key: '', screen: inFront(true).events } });
    actor.start();
    await waitFor(actor, (state) => state.matches('shown'));
    actor.send({ type: 'retry' });
    await vi.advanceTimersByTimeAsync(60_000);
    answer(overview());
    await waitFor(actor, (state) => state.matches('shown'));
    expect(reads('/arenas')).toBe(3);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(reads('/arenas')).toBe(3);
    actor.stop();
  });

  it('drops an old refusal once you come back and it reads again', async () => {
    vi.mocked(call).mockImplementation(async (path, init) => {
      if (path === '/arenas' && init?.method === 'POST') throw refused(409, { problem: 'limit' });
      return overview();
    });
    const { events, focus, blur } = inFront();
    const actor = createActor(newScreen, { input: { key: '', screen: events } }).start();
    focus();
    await waitFor(actor, (state) => state.matches('shown'));
    actor.send({
      type: 'act',
      command: {
        challengeId: 'picked',
        name: 'A',
        plan: [],
        days: 7,
        dailyTotal: false,
        endless: false,
        public: true,
        startsOn: '2026-12-01',
        stake: 20,
        size: 4,
      },
    });
    await waitFor(actor, (state) => state.matches('shown') && state.context.refused !== null);
    expect(actor.getSnapshot().context.refused).toEqual({ problem: 'limit' });
    blur();
    focus();
    await waitFor(actor, (state) => state.matches('shown') && state.context.refused === null);
    actor.stop();
  });
});

describe('joining an arena', () => {
  it('starts your arena run as soon as the join succeeds', async () => {
    vi.mocked(call)
      .mockResolvedValueOnce(invite())
      .mockResolvedValueOnce(detail({ id: invite().id }));
    const actor = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    await waitFor(actor, (state) => state.matches('shown'));
    actor.send({ type: 'act', command: 'join' });
    await waitFor(actor, (state) => state.matches('done'));
    expect(vi.mocked(keepArenaRuns).mock.calls.at(-1)?.[0]).toMatchObject([
      { arenaId: invite().id },
    ]);
    actor.stop();
  });

  it('opens Join again once a reload shows the arena still has room', async () => {
    vi.mocked(call)
      .mockResolvedValueOnce(invite())
      .mockRejectedValueOnce(refused(409, { problem: 'full' }))
      .mockResolvedValueOnce(invite({ problem: 'full' }))
      .mockResolvedValueOnce(invite());
    const actor = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    await waitFor(actor, (state) => state.matches('shown'));
    actor.send({ type: 'act', command: 'join' });
    await waitFor(
      actor,
      (state) => state.matches('shown') && state.context.data?.invite.problem === 'full',
    );
    expect(actor.getSnapshot().context.refused).toEqual({ problem: 'full' });
    actor.send({ type: 'retry' });
    await waitFor(
      actor,
      (state) => state.matches('shown') && state.context.data?.invite.problem === null,
    );
    expect(actor.getSnapshot().context.refused).toBeNull();
    actor.stop();
  });

  it('lets you join from a saved page only after it reads again, and not while offline', async () => {
    vi.mocked(call).mockResolvedValueOnce(invite());
    const first = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    await waitFor(first, (state) => state.matches('shown'));
    expect(first.getSnapshot().hasTag('live')).toBe(true);
    first.stop();

    vi.mocked(call).mockRejectedValueOnce(new TypeError('Network request failed'));
    const offline = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    expect(offline.getSnapshot().context.data?.invite.name).toBe('Squat month');
    offline.send({ type: 'act', command: 'join' });
    await waitFor(offline, (state) => state.matches('shown'));
    offline.send({ type: 'act', command: 'join' });
    expect(offline.getSnapshot().hasTag('live')).toBe(false);
    expect(sent('/arenas/invite/code/join')).toEqual([]);
    offline.stop();
  });

  it('takes Join away when the phone goes offline or a join fails for lack of connection, until a read succeeds', async () => {
    vi.mocked(call).mockResolvedValue(invite());
    const actor = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    await waitFor(actor, (state) => state.hasTag('live'));
    network.heard.forEach((heard) => heard({ isInternetReachable: false }));
    expect(actor.getSnapshot().hasTag('live')).toBe(false);
    actor.send({ type: 'retry' });
    await waitFor(actor, (state) => state.hasTag('live'));

    network.why = 'offline';
    vi.mocked(call).mockRejectedValueOnce(new TypeError('Network request failed'));
    actor.send({ type: 'act', command: 'join' });
    await waitFor(actor, (state) => state.matches('shown'));
    expect(actor.getSnapshot().context.failed).toBe('offline');
    expect(actor.getSnapshot().hasTag('live')).toBe(false);
    actor.send({ type: 'retry' });
    await waitFor(actor, (state) => state.hasTag('live'));
    expect(actor.getSnapshot().context.failed).toBeNull();
    actor.stop();
  });

  it('keeps no saved link page that says you are in, and forgets the link page when you leave', async () => {
    vi.mocked(call).mockResolvedValueOnce(invite({ member: true }));
    const member = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    await waitFor(member, (state) => state.matches('shown'));
    member.stop();
    expect(answers.has('invite:code')).toBe(false);

    vi.mocked(call)
      .mockResolvedValueOnce(invite())
      .mockResolvedValueOnce(detail({ code: 'code', state: 'waiting' }))
      .mockResolvedValueOnce(null);
    const link = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    await waitFor(link, (state) => state.matches('shown'));
    link.stop();
    expect(answers.has('invite:code')).toBe(true);
    const page = createActor(pageScreen, { input: { key: 'ladder', screen } }).start();
    await waitFor(page, (state) => state.hasTag('live'));
    page.send({ type: 'act', command: 'leave' });
    await waitFor(page, (state) => state.matches('done'));
    page.stop();
    expect(answers.has('invite:code')).toBe(false);
  });

  it('reads public arenas and a link page without a session once signed out, and keeps neither', async () => {
    kept.signedOut = true;
    vi.mocked(call)
      .mockResolvedValueOnce({ listed: [] })
      .mockResolvedValueOnce(invite({ problem: 'signIn' }));
    const list = createActor(publicScreen, { input: { key: '', screen } }).start();
    await waitFor(list, (state) => state.matches('shown'));
    expect(list.getSnapshot().context.data).toEqual({ listed: [] });
    list.stop();
    const link = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    await waitFor(link, (state) => state.matches('shown'));
    expect(link.getSnapshot().context.data?.invite.problem).toBe('signIn');
    link.stop();
    expect(answers.size).toBe(0);
  });

  it('tells only that a link no longer works', async () => {
    vi.mocked(call).mockRejectedValueOnce(refused(404, { problem: 'gone' }));
    const actor = createActor(inviteScreen, { input: { key: 'code', screen } }).start();
    await waitFor(actor, (state) => state.matches('shown'));
    expect(actor.getSnapshot().context).toMatchObject({
      data: null,
      refused: { problem: 'gone' },
    });
    actor.stop();
  });
});
