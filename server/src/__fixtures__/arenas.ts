import { expect, vi } from 'vite-plus/test';
import type { z } from 'zod';

import { addDays } from '@/lib/day';

import { call, env, signIn } from './worker';

export const send = (
  cookie: string,
  method: string,
  path: string,
  body?: object,
  phoneDate?: string | null,
) =>
  call(path, {
    method,
    phoneDate,
    headers: { cookie, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });

export const nickname = (cookie: string, name: string) =>
  send(cookie, 'PUT', '/nickname', { name });

export const PLAN = [{ steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10 } }], rounds: 1 }];

export const arena = (settings: object = {}) => ({
  id: crypto.randomUUID(),
  name: 'Squat week',
  plan: PLAN,
  days: 7,
  dailyTotal: false,
  endless: false,
  public: true,
  startsOn: addDays(new Date().toISOString().slice(0, 10), 2),
  stake: 5,
  size: 10,
  ...settings,
});

export const publish = (cookie: string, settings: object = {}) =>
  send(cookie, 'POST', '/arenas', arena(settings));

export const arenaRun = (arenaId: string, startedOn: string) => ({
  entity: 'run',
  entityId: `run-${arenaId}`,
  op: 'join',
  payload: {
    id: `run-${arenaId}`,
    challengeId: `challenge-${arenaId}`,
    pinnedVersionId: null,
    groupChallengeId: arenaId,
    startedOn,
    endedOn: null,
    endReason: null,
  },
});

export const squats = (
  arenaId: string,
  day: string,
  {
    reps = 10,
    exercise = 'squat',
    tzOffsetMin = 0,
    tz = '',
    logged = true,
    at = Date.parse(`${day}T08:00:00Z`),
    id = `workout-${arenaId}-${day}`,
  } = {},
) => {
  return {
    entity: 'workout',
    entityId: id,
    op: 'done',
    payload: {
      workout: {
        id,
        runId: `run-${arenaId}`,
        versionId: null,
        day,
        startedAt: at,
        endedAt: at + 120_000,
        tzOffsetMin,
        tz: tz || `Etc/GMT${tzOffsetMin > 0 ? '-' : '+'}${Math.abs(tzOffsetMin) / 60}`,
        appVersion: '1.0.0',
        sets: logged
          ? [
              {
                id: `${id}-set`,
                workoutId: id,
                planStep: 0,
                exercise,
                goal: { type: 'reps', n: 10 },
                reps,
                noReps: 0,
                heldMs: 0,
                startedAt: at,
                endedAt: at + 60_000,
                counterVersion: '1.1.0',
                attempts: [],
                metrics: null,
              },
            ]
          : [],
      },
    },
  };
};

let trainers = 0;
export async function trainer(name: string) {
  const n = ++trainers;
  const who = { sub: `google-arena-${n}`, email: `arena-${n}@example.com`, name };
  const cookie = await signIn(who);
  expect((await nickname(cookie, `${name}${n}`)).status).toBe(204);
  return { who, cookie, nickname: `${name}${n}` };
}
export type Trainer = Awaited<ReturnType<typeof trainer>>;

export const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
export const read = async <T>(schema: z.ZodType<T>, response: Response | Promise<Response>) => {
  const answered = await response;
  expect(answered.status).toBe(200);
  return schema.parse(await answered.json());
};
export const get = async <T>(schema: z.ZodType<T>, { who }: Pick<Trainer, 'who'>, path: string) =>
  read(schema, call(path, { headers: { cookie: await signIn(who) } }));
export const joinBy = (who: Pick<Trainer, 'cookie'>, code: string) =>
  send(who.cookie, 'POST', `/arenas/invite/${code}/join`);
export const leave = (who: Pick<Trainer, 'cookie'>, id: string, refund: boolean) =>
  send(who.cookie, 'POST', `/arenas/${id}/leave`, { refund });

export function racing(matches: (sql: string) => boolean, ...actions: (() => Promise<unknown>)[]) {
  const pending = [...actions];
  const race = async (sql: string) => {
    if (matches(sql)) await pending.shift()?.();
  };
  const real = new WeakMap<object, { statement: D1PreparedStatement; sql: string }>();
  const wrap = (statement: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const wrapped = new Proxy(statement, {
      get(target, key) {
        if (key === 'bind') {
          return (...values: unknown[]) => wrap(target.bind(...values), sql);
        }
        const value: unknown = Reflect.get(target, key);
        if (typeof value !== 'function') return value;
        if (key !== 'run' && key !== 'all' && key !== 'first' && key !== 'raw') {
          return value.bind(target);
        }
        return async (...args: unknown[]) => {
          await race(sql);
          return Reflect.apply(value, target, args);
        };
      },
    });
    real.set(wrapped, { statement, sql });
    return wrapped;
  };
  const db = new Proxy(env.DB, {
    get(target, key) {
      if (key === 'prepare') return (sql: string) => wrap(target.prepare(sql), sql);
      if (key === 'batch') {
        return async (statements: D1PreparedStatement[]) => {
          const found = statements.map((s) => real.get(s));
          for (const one of found) if (one) await race(one.sql);
          return target.batch(statements.map((s, i) => found[i]?.statement ?? s));
        };
      }
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { ...env, DB: db, raced: () => pending.length === 0 };
}
