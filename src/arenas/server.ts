import { call, Refused } from '@/account/call';
import { SessionGone } from '@/account/server';
import { sessionNow } from '@/account/store';
import { keepArenaRuns, leaveArena, type ArenaRun } from '@/challenges/library';
import { arenaChallenge, freeKarma, rematch } from './arena-view';
import {
  detail,
  history,
  invite,
  nicknameCheck,
  overview,
  type Card,
  type Detail,
  type Invite,
  type NewArena,
  type Overview,
} from './contract';
import { serverScreen, type Act } from './server-machine';

async function ask(path: string, init?: Parameters<typeof call>[1]) {
  const session = sessionNow();
  const answer = await call(path, init).catch((error: unknown) => {
    throw sessionNow() === session ? error : new SessionGone();
  });
  if (sessionNow() !== session) throw new SessionGone();
  return answer;
}

let sent = 0;
let overviewAt = 0;
const arenaAt = new Map<string, number>();

function arenaTurn(id: string) {
  const turn = ++sent;
  return (write: () => void) => {
    if (turn < Math.max(overviewAt, arenaAt.get(id) ?? 0)) return;
    arenaAt.set(id, turn);
    write();
  };
}

function overviewTurn() {
  const turn = ++sent;
  return (write: (owns: (id: string) => boolean) => void) => {
    if (turn < overviewAt) return;
    overviewAt = turn;
    for (const [id, at] of arenaAt) if (at < turn) arenaAt.delete(id);
    write((id) => !arenaAt.has(id));
  };
}

function playing(arena: Card | Detail): ArenaRun[] {
  if (arena.state === 'ended' || arena.state === 'cancelled' || arena.you.status === 'out') {
    return [];
  }
  const challenge = arenaChallenge(arena);
  return challenge ? [{ arenaId: arena.id, startsOn: arena.startsOn, challenge }] : [];
}

export async function readOverview() {
  const apply = overviewTurn();
  const read = overview.parse(await ask('/arenas'));
  apply((owns) => keepArenaRuns(read.mine.flatMap(playing), owns));
  return read;
}

export async function readDetail(id: string) {
  const apply = arenaTurn(id);
  const answer = await ask(`/arenas/${encodeURIComponent(id)}`).catch((error: unknown) => {
    if (error instanceof Refused && error.status === 404) apply(() => leaveArena(id));
    throw error;
  });
  const read = detail.parse(answer);
  apply(() => keepArenaRuns(playing(read), (arena) => arena === id));
  return read;
}

export const readHistory = async () => history.parse(await ask('/arenas/history'));

export const readInvite = async (code: string) =>
  invite.parse(await ask(`/arenas/invite/${encodeURIComponent(code)}`));

export const checkNickname = async (name: string) =>
  nicknameCheck.parse(await ask(`/nickname/check?name=${encodeURIComponent(name)}`));

export const setNickname = (name: string) => ask('/nickname', { method: 'PUT', body: { name } });

export const seeResults = (ids: string[]) =>
  ask('/arenas/results/seen', { method: 'POST', body: { ids } });

export type TabCommand = { seen: string };

const seeing: Act<Overview, TabCommand> = async (_, { seen }, data) => {
  await seeResults([seen]);
  return { data: { ...data, results: data.results.filter(({ id }) => id !== seen) }, done: false };
};

export type PageCommand = 'leave' | 'cancel';

const quitting: Act<Detail, PageCommand> = async (id, command, data) => {
  const apply = arenaTurn(id);
  await ask(`/arenas/${encodeURIComponent(id)}/${command}`, { method: 'POST' });
  apply(() => leaveArena(id));
  return { data, done: true };
};

export type Joining = { invite: Invite; arena: Detail | null };

const joining: Act<Joining, 'join'> = async (code, _, data) => {
  const arena = detail.parse(
    await ask(`/arenas/invite/${encodeURIComponent(code)}/join`, { method: 'POST' }),
  );
  return { data: { ...data, arena }, done: true };
};

export type Publishing = {
  overview: Overview;
  again: ReturnType<typeof rematch> | null;
  arena: Detail | null;
};

const publishing: Act<Publishing, NewArena> = async (_, body, data) => {
  const arena = detail.parse(await ask('/arenas', { method: 'POST', body }));
  return { data: { ...data, arena }, done: true };
};

async function readNew(from: string): Promise<Publishing> {
  const read = await readOverview();
  const again = from ? rematch(await readDetail(from), freeKarma(read)) : null;
  return { overview: read, again, arena: null };
}

export const tabScreen = serverScreen('arenas', readOverview, seeing);
export const pageScreen = serverScreen('arena', readDetail, quitting);
export const historyScreen = serverScreen('arena history', readHistory);
export const inviteScreen = serverScreen(
  'arena invite',
  async (code): Promise<Joining> => ({ invite: await readInvite(code), arena: null }),
  joining,
);
export const newScreen = serverScreen('new arena', readNew, publishing);
