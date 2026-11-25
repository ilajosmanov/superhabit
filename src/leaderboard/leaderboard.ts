import { AppState } from 'react-native';
import { assign, fromCallback, fromPromise, setup, type SnapshotFrom } from 'xstate';
import { z } from 'zod';
import { t } from 'i18next';

import { call, Refused, thrown, whyCallFailed, type CallFailure } from '@/account/call';
import { resultSeen, seeResult } from './store';
import { dateLocale } from '@/lib/day';

const league = z.enum(['bronze', 'silver', 'gold']);
export type League = z.infer<typeof league>;

const row = z.object({
  rank: z.number(),
  you: z.boolean(),
  name: z.string().nullable(),
  image: z.string().nullable(),
  points: z.number(),
  league,
  move: z.enum(['up', 'stay', 'down']),
});
export type Row = z.infer<typeof row>;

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
export type Board = z.infer<typeof boardSchema>;

export type Problem = CallFailure | 'closing';

const closing = (error: unknown) => error instanceof Refused && error.status === 503;

const loading = fromPromise(async () => {
  return boardSchema.parse(await call('/leaderboard'));
});

const choosing = fromPromise<void, boolean>(async ({ input: visible }) => {
  await call('/leaderboard/visibility', { method: 'PUT', body: { visible } });
});

export type TabEvents = (event: 'focus' | 'blur', listener: () => void) => () => void;

const opened = fromCallback<{ type: 'opened' }, { tab: TabEvents }>(({ sendBack, input }) => {
  let inFront = false;
  const unfocus = input.tab('focus', () => {
    inFront = true;
    sendBack({ type: 'opened' });
  });
  const unblur = input.tab('blur', () => (inFront = false));
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active' && inFront) sendBack({ type: 'opened' });
  });
  return () => {
    unfocus();
    unblur();
    foreground.remove();
  };
});

export const leaderboard = setup<
  {
    tab: TabEvents;
    board: Board | null;
    problem: Problem | null;
    readAt: number;
    later: boolean;
    saveFailed: CallFailure | null;
    pending: boolean | null;
    seen: string | null;
    pulled: boolean;
  },
  | { type: 'show'; visible: boolean }
  | { type: 'later' }
  | { type: 'retry' }
  | { type: 'opened' }
  | { type: 'seen' },
  {
    loading: typeof loading;
    choosing: typeof choosing;
    whyCallFailed: typeof whyCallFailed;
    opened: typeof opened;
  },
  {},
  {},
  {},
  never,
  string,
  { tab: TabEvents }
>({ actors: { loading, choosing, whyCallFailed, opened } }).createMachine({
  context: ({ input }) => ({
    tab: input.tab,
    board: null,
    problem: null,
    readAt: 0,
    later: false,
    saveFailed: null,
    pending: null,
    seen: resultSeen(),
    pulled: false,
  }),
  invoke: { src: 'opened', input: ({ context }) => ({ tab: context.tab }) },
  on: {
    opened: { actions: assign({ later: false }) },
    show: {
      guard: ({ context }) => context.board !== null && context.pending === null,
      target: '.choosing',
      actions: assign({ pending: ({ event }) => event.visible, saveFailed: null }),
    },
    later: { actions: assign({ later: true }) },
    seen: {
      guard: ({ context }) => !!context.board?.last,
      actions: [
        assign({ seen: ({ context }) => context.board?.last?.week ?? null }),
        ({ context }) => {
          if (context.board?.last) seeResult(context.board.last.week);
        },
      ],
    },
  },
  initial: 'loading',
  states: {
    loading: {
      on: { retry: { actions: assign({ pulled: true }) } },
      invoke: {
        src: 'loading',
        onDone: {
          target: 'shown',
          actions: assign({
            board: ({ event }) => event.output,
            problem: null,
            readAt: () => Date.now(),
          }),
        },
        onError: [
          {
            guard: ({ event }) => closing(event.error),
            target: 'shown',
            actions: assign({ problem: 'closing', readAt: () => Date.now() }),
          },
          { target: 'failing', actions: ({ event }) => console.warn('[leaderboard]', event.error) },
        ],
      },
    },
    failing: {
      on: { retry: { actions: assign({ pulled: true }) } },
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: {
          target: 'shown',
          actions: assign({ problem: ({ event }) => event.output, readAt: () => Date.now() }),
        },
        onError: {
          target: 'shown',
          actions: assign({ problem: 'failed', readAt: () => Date.now() }),
        },
      },
    },
    shown: {
      entry: assign({ pulled: false }),
      on: {
        retry: { target: 'loading', actions: assign({ pulled: true }) },
        opened: { target: 'loading', actions: assign({ later: false }) },
      },
    },
    choosing: {
      invoke: {
        src: 'choosing',
        input: ({ context }) => context.pending === true,
        onDone: {
          target: 'shown',
          actions: assign({
            board: ({ context }) => context.board && { ...context.board, visible: context.pending },
            pending: null,
          }),
        },
        onError: {
          target: 'unsaved',
          actions: [
            assign({ pending: null }),
            ({ event }) => console.warn('[leaderboard]', event.error),
          ],
        },
      },
    },
    unsaved: {
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'loading', actions: assign({ saveFailed: ({ event }) => event.output }) },
        onError: { target: 'loading', actions: assign({ saveFailed: 'failed' }) },
      },
    },
  },
});

export function asksVisibility(snapshot: SnapshotFrom<typeof leaderboard>): boolean {
  return (
    snapshot.context.board?.visible === null &&
    !snapshot.context.later &&
    snapshot.can({ type: 'show', visible: true })
  );
}

export const LEAGUES: League[] = ['bronze', 'silver', 'gold'];
export const ABOVE: Record<League, League | null> = {
  bronze: 'silver',
  silver: 'gold',
  gold: null,
};
export const BELOW: Record<League, League | null> = {
  bronze: null,
  silver: 'bronze',
  gold: 'silver',
};

export const leagueName = (league: League) => t(`league:names.${league}`);
const ordinal = (n: number) => t('league:place', { count: n, ordinal: true });

const behind = (place: number, gap: number) =>
  gap > 0
    ? t('league:behind', { place: ordinal(place), count: gap })
    : t('league:level', { place: ordinal(place) });

export const unseenClose = ({ last }: Board, seen: string | null) =>
  last && last.week !== seen ? last : null;

export const scored = ({ rows }: Board) => rows.some((row) => row.points > 0);

export function standing(board: Board) {
  const { rows, league, zone, last } = board;
  const above = ABOVE[league];
  const below = BELOW[league];
  const you = rows.find((row) => row.you);
  const n = rows.length;
  if (you?.move === 'down' && below) {
    return t('league:dropTo', {
      league: leagueName(below),
      count: rows[n - zone - 1].points - you.points + 1,
    });
  }
  if (!you || !scored(board)) {
    return last ? t('league:newWeek') : t('league:everyRep');
  }
  const { rank, points: mine } = you;
  if (above && you.move === 'up') {
    const next = rows.findLastIndex((row) => row.move === 'up') + 1;
    return rows[next]
      ? t('league:moveUpBehind', {
          league: leagueName(above),
          behind: behind(next + 1, mine - rows[next].points),
        })
      : t('league:moveUp', { league: leagueName(above) });
  }
  if (above) {
    const movers = Math.max(zone, 1);
    const line = rank <= movers ? 0 : rows[movers - 1].points;
    return t('league:fromMoving', {
      count: Math.max(1, line - mine + 1),
      league: leagueName(above),
    });
  }
  if (rank === 1) {
    const second = rows[1];
    return second
      ? t('league:leadGoldBehind', { behind: behind(2, mine - second.points) })
      : t('league:leadGold');
  }
  const lead = zone > 0 ? mine - rows[n - zone].points : 0;
  return lead > 0 ? t('league:safeGoldLead', { count: lead }) : t('league:safeGold');
}

const SHOWN = 10;

export function shownRows(rows: Row[]): (Row | number)[] {
  const you = rows.findIndex((row) => row.you);
  const size = rows.length;
  if (you < 0 || size <= SHOWN) return rows.slice(0, SHOWN);
  if (you < SHOWN) return [...rows.slice(0, SHOWN), size - SHOWN];
  const from = Math.min(you - 1, size - 3);
  const after = size - from - 3;
  return [
    ...rows.slice(0, 7),
    from - 7,
    ...rows.slice(from, from + 3),
    ...(after > 0 ? [after] : []),
  ];
}

export const bonusOf = ({ perDay, days: cap }: Board['bonus'], days: number) =>
  Math.round(perDay * (Math.max(1, Math.min(days, cap)) - 1) * 100);

const DAY = 24 * 60 * 60 * 1000;
export const weekDay = (endsAt: number, now: number) =>
  Math.min(6, Math.max(0, Math.floor((now - (endsAt - 7 * DAY)) / DAY)));

export function lastWeekWords(league: League, last: NonNullable<Board['last']>) {
  const now = leagueName(league);
  const was = LEAGUES.indexOf(last.league);
  const is = LEAGUES.indexOf(league);
  const above = ABOVE[league];
  const below = BELOW[league];
  const title =
    is > was
      ? t('league:upTo', { league: now })
      : is < was
        ? t('league:backTo', { league: now })
        : t('league:again', { league: now });
  const asks = !above
    ? t('league:asksGold')
    : !below
      ? t('league:asksBronze', { above: leagueName(above) })
      : t('league:asksMiddle', { above: leagueName(above), below: leagueName(below) });
  return {
    title,
    finished: t('league:finished', {
      place: ordinal(last.rank),
      count: last.points,
    }).toLocaleUpperCase(),
    text: t('league:newBoard', { asks }),
  };
}

const HOUR = 60 * 60 * 1000;

export function endsIn(endsAt: number, now: number) {
  if (endsAt <= now) return t('league:ended');
  const hours = Math.ceil((endsAt - now) / HOUR);
  return hours < 24
    ? t('league:endsHours', { count: hours })
    : t('league:endsDays', { count: Math.ceil(hours / 24) });
}

export const weekLetters = (endsAt: number) =>
  Array.from({ length: 7 }, (_, i) =>
    new Date(endsAt - (7 - i) * DAY + DAY / 2).toLocaleDateString(dateLocale(), {
      weekday: 'narrow',
    }),
  );

export const closesAt = (endsAt: number) =>
  new Date(endsAt).toLocaleString(dateLocale(), {
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
