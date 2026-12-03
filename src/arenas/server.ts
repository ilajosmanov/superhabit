import { uuid } from 'expo';

import { call, Refused } from '@/account/call';
import { SessionGone } from '@/account/server';
import { cookieCrossed, sessionNow } from '@/account/store';
import { keepArenaRuns, leaveArena, type ArenaRun } from '@/challenges/library';
import { replanReminders } from '@/challenges/replans';
import { account } from '@/storage/account';
import { arenaChallenge, cycleStart } from './arena-view';
import {
  detail,
  history,
  invite,
  lastDay,
  nicknameCheck,
  overview,
  publicList,
  type Card,
  type Detail,
  type Invite,
  type NewArena,
  type Overview,
} from './contract';
import { rematch } from './new-arena';
import { refusedFor, serverScreen, type Act } from './server-machine';
import { saveAnswer, savedAnswer } from './store';
import type { z } from 'zod';

function shows(members: boolean) {
  const kept = account();
  return !!kept && !kept.signedOut && !cookieCrossed() && !(members && kept.anonymous);
}

function kept<T>(schema: z.ZodType<T>, screen: string, members = false) {
  return {
    read: () => (shows(members) ? (schema.safeParse(savedAnswer(screen)).data ?? null) : null),
    write: (value: T | null) => {
      if (value === null || shows(members)) saveAnswer(screen, value);
    },
  };
}

const overviewSaved = kept(overview, 'overview');
const overviewKept = {
  read: overviewSaved.read,
  write: (value: Overview | null) => {
    overviewSaved.write(value);
    replanReminders();
  },
};
const historyKept = kept(history, 'history', true);
const detailKept = (id: string) => kept(detail, `detail:${id}`, true);
const inviteKept = (code: string) => kept(invite, `invite:${code}`);
const publicKept = kept(publicList, 'public');

export const organizesKept = () => overviewKept.read()?.organizing === true;

export const arenaEnds = () =>
  new Map(
    (overviewKept.read()?.mine ?? [])
      .filter(({ state, you }) => state !== 'judging' && you.status === 'in')
      .map((card) => [card.id, lastDay(card)]),
  );

function sessionGone() {
  if (account()?.signedOut) throw new SessionGone('signed out');
  if (cookieCrossed()) throw new SessionGone('a sign-in is still switching accounts');
}

function sameAccount() {
  sessionGone();
  const session = sessionNow();
  return () => {
    sessionGone();
    if (sessionNow() !== session) throw new SessionGone('the account changed during the call');
  };
}

async function ask(path: string, init?: Parameters<typeof call>[1], mine = sameAccount()) {
  const answer = await call(path, init).catch((error: unknown) => {
    mine();
    throw error;
  });
  mine();
  return answer;
}

let sent = 0;
let overviewAt = 0;
const arenaAt = new Map<string, number>();

function arenaTurn(id: string, mine = sameAccount()) {
  const turn = ++sent;
  return (write: () => void) => {
    mine();
    if (turn < Math.max(overviewAt, arenaAt.get(id) ?? 0)) return;
    arenaAt.set(id, turn);
    write();
  };
}

function overviewTurn() {
  const mine = sameAccount();
  const turn = ++sent;
  return (write: (owns: (id: string) => boolean, newest: boolean) => void) => {
    mine();
    if (turn < overviewAt) return;
    overviewAt = turn;
    for (const [id, at] of arenaAt) if (at < turn) arenaAt.delete(id);
    write((id) => !arenaAt.has(id), arenaAt.size === 0);
  };
}

const picks = new Map<string, string>();

function playing(arena: Card | Detail): ArenaRun[] {
  if ((arena.state !== 'waiting' && arena.state !== 'running') || arena.you.status === 'out') {
    return [];
  }
  const challenge = arenaChallenge(arena);
  const picked = picks.get(arena.id);
  return challenge
    ? [{ arenaId: arena.id, startsOn: cycleStart(arena), challenge, ...(picked && { picked }) }]
    : [];
}

export async function readOverview() {
  const apply = overviewTurn();
  const read = overview.parse(await ask('/arenas'));
  apply((owns, newest) => {
    keepArenaRuns(read.mine.flatMap(playing), owns);
    if (newest) overviewKept.write(read);
  });
  return read;
}

export async function readDetail(id: string) {
  const apply = arenaTurn(id);
  const answer = await ask(`/arenas/${encodeURIComponent(id)}`).catch((error: unknown) => {
    if (error instanceof Refused && error.status === 404) {
      apply(() => {
        leaveArena(id);
        detailKept(id).write(null);
      });
    }
    throw error;
  });
  const read = detail.parse(answer);
  apply(() => {
    keepArenaRuns(playing(read), (arena) => arena === id);
    detailKept(id).write(read);
  });
  return read;
}

async function readHistory() {
  const mine = sameAccount();
  const read = history.parse(await ask('/arenas/history', undefined, mine));
  mine();
  historyKept.write(read);
  return read;
}

async function readOpen<T>(path: string, schema: z.ZodType<T>, keep: (read: T) => void) {
  if (account()?.signedOut) return schema.parse(await call(path));
  const mine = sameAccount();
  const read = schema.parse(await ask(path, undefined, mine));
  mine();
  keep(read);
  return read;
}

const readPublic = () => readOpen('/arenas/public', publicList, publicKept.write);

const readInvite = (code: string) =>
  readOpen(`/arenas/invite/${encodeURIComponent(code)}`, invite, (read) =>
    inviteKept(code).write(read.member ? null : read),
  );

export const checkNickname = async (name: string) =>
  nicknameCheck.parse(await ask(`/nickname/check?name=${encodeURIComponent(name)}`));

export const setNickname = (name: string) => ask('/nickname', { method: 'PUT', body: { name } });

const seeResults = (ids: string[], mine = sameAccount()) =>
  ask('/arenas/results/seen', { method: 'POST', body: { ids } }, mine);

type TabCommand = { seen: string };

const seeing: Act<Overview, TabCommand> = async (_, { seen }, data) => {
  const mine = sameAccount();
  await seeResults([seen], mine);
  const read = { ...data, results: data.results.filter(({ id }) => id !== seen) };
  mine();
  overviewKept.write(read);
  return { data: read, done: false };
};

type PageCommand = 'leave' | 'cancel' | 'seen';

function refunded({ id, stake }: Detail) {
  const read = overviewKept.read();
  if (!read?.mine.some((card) => card.id === id)) return;
  overviewKept.write({
    ...read,
    free: read.free + stake,
    reserved: Math.max(0, read.reserved - stake),
    mine: read.mine.filter((card) => card.id !== id),
  });
}

const onPage: Act<Detail, PageCommand> = async (id, command, data) => {
  const path = `/arenas/${encodeURIComponent(id)}`;
  if (command === 'seen') {
    await seeResults([id]);
    return { data, done: false };
  }
  const body = command === 'leave' ? { refund: data.state === 'waiting' } : undefined;
  const mine = sameAccount();
  await ask(`${path}/${command}`, { method: 'POST', body }, mine).catch((error: unknown) => {
    if (command !== 'leave' || refusedFor(error)?.problem !== 'gone') throw error;
  });
  arenaTurn(
    id,
    mine,
  )(() => {
    leaveArena(id);
    detailKept(id).write(null);
    inviteKept(data.code).write(null);
    if (data.state === 'waiting') refunded(data);
  });
  return { data, done: true };
};

export type Joining = { invite: Invite; arena: Detail | null };

const joining: Act<Joining, 'join'> = async (code, _, data) => {
  const apply = arenaTurn(data.invite.id);
  const arena = detail.parse(
    await ask(`/arenas/invite/${encodeURIComponent(code)}/join`, { method: 'POST' }),
  );
  apply(() => {
    keepArenaRuns(playing(arena), (arenaId) => arenaId === arena.id);
    detailKept(arena.id).write(arena);
  });
  return { data: { ...data, arena }, done: true };
};

export type Publishing = {
  form: string;
  overview: Overview;
  again: ReturnType<typeof rematch> | null;
  arena: Detail | null;
};

export type Draft = Omit<NewArena, 'id' | 'plan'> & { plan: unknown; challengeId: string };

const publishing: Act<Publishing, Draft> = async (_, body, data) => {
  const id = uuid.v5(JSON.stringify(body), data.form);
  const apply = arenaTurn(id);
  const { challengeId, ...sent } = body;
  picks.set(id, challengeId);
  const arena = detail.parse(await ask('/arenas', { method: 'POST', body: { ...sent, id } }));
  apply(() => {
    keepArenaRuns(playing(arena), (arenaId) => arenaId === arena.id);
    detailKept(arena.id).write(arena);
  });
  return { data: { ...data, arena }, done: true };
};

async function readNew(from: string, shown: Publishing | null): Promise<Publishing> {
  const read = await readOverview();
  const again = from ? rematch(await readDetail(from), read.free) : null;
  return { form: shown?.form ?? uuid.v4(), overview: read, again, arena: null };
}

function savedNew(from: string, shown: Publishing | null): Publishing | null {
  const read = overviewKept.read();
  const ended = from ? detailKept(from).read() : null;
  if (!read || (from && !ended)) return null;
  return {
    form: shown?.form ?? uuid.v4(),
    overview: read,
    again: ended && rematch(ended, read.free),
    arena: null,
  };
}

function savedInvite(code: string): Joining | null {
  const read = inviteKept(code).read();
  return read && { invite: read, arena: null };
}

export const tabScreen = serverScreen('arenas', readOverview, seeing, overviewKept.read);
export const publicScreen = serverScreen('public arenas', readPublic, undefined, publicKept.read);
export const pageScreen = serverScreen('arena', readDetail, onPage, (id) => detailKept(id).read());
export const historyScreen = serverScreen(
  'arena history',
  readHistory,
  undefined,
  historyKept.read,
);
export const inviteScreen = serverScreen(
  'arena invite',
  async (code): Promise<Joining> => ({ invite: await readInvite(code), arena: null }),
  joining,
  savedInvite,
);
export const newScreen = serverScreen('new arena', readNew, publishing, savedNew);
