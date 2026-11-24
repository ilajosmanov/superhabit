import { eq, inArray } from 'drizzle-orm';

import { inList, type Db } from '../db/db';
import { nicknames, user } from '../db/schema';

const FORMAT = /^[a-z][a-z0-9._]{2,19}$/i;
export const validNickname = (name: string) => FORMAT.test(name);

export async function nicknameOf(db: Db, userId: string) {
  return (await nicknamesOf(db, [userId])).get(userId) ?? null;
}

export async function nicknamesOf(db: Db, userIds: readonly string[]) {
  const rows =
    userIds.length === 0
      ? []
      : await db
          .select({ userId: nicknames.userId, name: nicknames.name })
          .from(nicknames)
          .innerJoin(user, eq(user.id, nicknames.userId))
          .where(inList(nicknames.userId, userIds));
  return new Map(rows.map((row) => [row.userId, row.name]));
}

const IDEAS = 3;

export async function checkNickname(db: Db, name: string) {
  if (!validNickname(name)) return { free: false, valid: false, ideas: [] };
  const suffixes = Array.from({ length: 12 }, (_, i) =>
    String(Math.floor(Math.random() * 10 ** (2 + (i % 3)))),
  );
  const candidates = [name, ...suffixes.map((n) => name.slice(0, 20 - n.length) + n)];
  const taken = new Set(
    (
      await db
        .select({ key: nicknames.key })
        .from(nicknames)
        .where(
          inArray(
            nicknames.key,
            candidates.map((c) => c.toLowerCase()),
          ),
        )
    ).map((row) => row.key),
  );
  const free = !taken.has(name.toLowerCase());
  const ideas = free
    ? []
    : [...new Set(candidates.slice(1))].filter((c) => !taken.has(c.toLowerCase())).slice(0, IDEAS);
  return { free, valid: true, ideas };
}

export async function claimNickname(db: Db, userId: string, name: string) {
  if (await nicknameOf(db, userId)) return 'set';
  const claimed = await db
    .insert(nicknames)
    .values({ userId, name, key: name.toLowerCase(), createdAt: Date.now() })
    .onConflictDoNothing()
    .returning();
  if (claimed.length > 0) return 'claimed';
  return (await nicknameOf(db, userId)) ? 'set' : 'taken';
}
