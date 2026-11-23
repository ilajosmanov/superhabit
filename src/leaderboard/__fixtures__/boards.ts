import type { Board, League, Row } from '@/leaderboard/leaderboard';

type Person = [name: string | null, points: number];

const PEOPLE: Record<League, Person[]> = {
  gold: [
    ['Dana R.', 910],
    ['Sven A.', 860],
    ['Mia K.', 805],
    ['Hugo B.', 760],
    [null, 700],
    ['Yara S.', 655],
    ['Theo P.', 610],
    ['Lina M.', 540],
    ['Oskar F.', 500],
    [null, 455],
    ['Nadia R.', 410],
    ['Felix W.', 360],
    ['Ines T.', 300],
    ['Paul G.', 220],
    ['Zoe H.', 140],
  ],
  silver: [
    ['Ivo P.', 702],
    ['Lena V.', 650],
    ['Noor H.', 610],
    [null, 560],
    ['Jonas B.', 498],
    ['Kai M.', 470],
    ['Rui C.', 430],
    ['Eva S.', 401],
    ['Max L.', 388],
    [null, 350],
    ['Tara D.', 300],
    ['Ben O.', 240],
    ['Ana J.', 150],
    ['Liam K.', 40],
  ],
  bronze: [
    ['Marek K.', 730],
    ['Tom R.', 520],
    ['Aiko N.', 455],
    ['Priya S.', 400],
    [null, 300],
    ['Femi A.', 260],
    ['Sara T.', 190],
    ['Leo M.', 120],
    [null, 60],
    ['Omar H.', 30],
    ['Gus V.', 12],
    ['Ada W.', 0],
  ],
};

export const zoneOf = (n: number) => Math.min(5, Math.floor(n / 3));

export function rowsOf(league: League, people: Person[], you = -1): Row[] {
  const k = zoneOf(people.length);
  return people.map(([name, points], i) => ({
    rank: i + 1,
    you: i === you,
    name: i === you ? 'Ann L.' : name,
    image: null,
    points,
    league,
    move:
      (i < k || i === 0) && points > 0 && league !== 'gold'
        ? 'up'
        : i >= people.length - k && league !== 'bronze'
          ? 'down'
          : 'stay',
  }));
}

export const READ_AT = Date.parse('2026-11-26T12:00:00Z');

function boardOf(league: League, you: number, people: Record<League, Person[]> = PEOPLE): Board {
  const rows = rowsOf(league, people[league], you);
  return {
    week: '2026-11-23',
    endsAt: Date.parse('2026-11-30T00:00:00Z'),
    league,
    visible: true,
    rows,
    others: (['gold', 'silver', 'bronze'] as const)
      .filter((other) => other !== league && people[other].length > 0)
      .map((other) => ({
        league: other,
        size: people[other].length,
        rows: rowsOf(other, people[other]).slice(0, 10),
      })),
    zone: zoneOf(rows.length),
    last: null,
    rates: [
      { exercise: 'squat', per: 'rep', points: 1 },
      { exercise: 'plank', per: 'second', points: 1 },
    ],
    bonus: { perDay: 0.05, days: 11 },
  };
}

const quiet = (people: Person[]) => people.map(([name]): Person => [name, 0]);

export const BOARDS = {
  today: boardOf('silver', 0, { gold: [], silver: [['Ann L.', 120]], bronze: [['Marek K.', 80]] }),
  'sixth-silver': boardOf('silver', 5),
  'thirteenth-silver': boardOf('silver', 12),
  'last-gold': boardOf('gold', 14),
  'fourth-bronze': boardOf('bronze', 3),
  start: boardOf('bronze', 2, { gold: [], silver: [], bronze: quiet(PEOPLE.bronze.slice(0, 5)) }),
  'up-to-gold': {
    ...boardOf('gold', 14),
    last: { week: '2026-11-16', league: 'silver', rank: 1, points: 702 },
  },
} satisfies Record<string, Board>;

export type BoardState = keyof typeof BOARDS;
