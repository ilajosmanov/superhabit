import type { AndroidSymbol } from 'expo-symbols';

import {
  arenaPlan,
  challengeDay,
  KARMA_PER_DAY,
  lastDay,
  lengthOf,
  TIERS,
  type Card,
  type Detail,
  type Listing,
  type Overview,
  type Person,
  type Refusal,
  type Tier,
} from './contract';
import { toEntry, type CatalogEntry } from '@/challenges/catalog';
import type { RunView } from '@/challenges/run-view';
import { addDays, dateParts, daysBetween, shortDate, type Day } from '@/lib/day';
import { capitalise } from '@/lib/text';
import type { Challenge } from '@/workout/plan/plan';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const monthOf = (day: Day) => MONTHS[Number(day.slice(5, 7)) - 1];
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function longDate(day: Day) {
  const date = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${monthOf(day)}`;
}

export const tierName = (tier: Tier) => capitalise(tier);

export function nextTier(karma: number): string {
  if (karma >= TIERS.gold) return 'TOP TIER';
  if (karma >= TIERS.silver) return `${TIERS.gold - karma} TO GOLD`;
  return `${TIERS.silver - karma} TO SILVER`;
}

export function refusalText(refusal: Refusal) {
  switch (refusal.problem) {
    case 'clock':
      return "Your phone's date is off. Set it right, then try again.";
    case 'signIn':
      return 'Sign in with Google to use arenas.';
    case 'notOrganizer':
      return 'Only the person who started this arena can do that.';
    case 'gone':
      return 'This arena no longer exists.';
    case 'started':
      return 'This arena has started. Joining closed then.';
    case 'full':
      return 'This arena is full.';
    case 'karma':
      return "You don't have that much free karma.";
    case 'cancelled':
      return 'This arena was called off.';
    case 'over':
      return 'This arena is already over.';
    case 'start':
      return 'That start day can no longer be picked. Pick another.';
    case 'nickname':
      return 'Pick a nickname first.';
    case 'limit':
      return 'On the free plan you run one arena of your own at a time.';
    case 'taken':
    case 'set':
    case 'busy':
      return 'Something changed at the same time. Try again.';
  }
}

type Copy = { name: string; plan: unknown; days: number; dailyTotal: boolean };

export function arenaChallenge(arena: Copy): Challenge | null {
  const plan = arenaPlan(arena);
  return (
    plan && {
      name: arena.name,
      days: arena.days,
      dailyTotal: arena.dailyTotal,
      restartOnMiss: false,
      ...plan,
    }
  );
}

export const cycleStart = (arena: Pick<Card, 'startsOn' | 'days' | 'day'>) =>
  addDays(arena.startsOn, arena.day === null ? 0 : arena.day - challengeDay(arena, arena.day));

export function entryOf(arena: Copy & { id: string }): CatalogEntry | null {
  const challenge = arenaChallenge(arena);
  return challenge && toEntry(arena.id, challenge);
}

export const stepNames = (entry: CatalogEntry | null) =>
  entry ? [...new Set(entry.steps.map((step) => step.name))].join(', ') : '';

export const totalKarma = ({ free, reserved }: Pick<Overview, 'free' | 'reserved'>) =>
  free + reserved;

export const trainsOn = (detail: Detail, today: Day) =>
  detail.state === 'running' &&
  detail.you.status === 'in' &&
  detail.startsOn <= today &&
  today <= lastDay(detail);

export const joinOpen = (detail: Pick<Detail, 'state' | 'day'>) =>
  detail.state === 'waiting' || (detail.state === 'running' && detail.day === 1);

export function takeoverLine(
  run: RunView | null,
  trained: boolean,
  startsOn: Day,
  today: Day,
): string | null {
  if (!run) return null;
  const from = run.startsIn ? addDays(today, run.startsIn) : run.from;
  if (trained && addDays(from, run.days) <= startsOn) return null;
  if (run.startsIn) return `Your run planned for ${shortDate(from)} is replaced.`;
  if (!trained) return 'Your run is replaced and you start day 1 with everyone.';
  const when = startsOn <= today ? 'today' : `on ${shortDate(startsOn)}`;
  return `You're on day ${run.day}. Your run stops ${when} and you start day 1 with everyone.`;
}

export const organizes = (detail: Pick<Detail, 'people'>) =>
  detail.people.some((person) => person.you && person.organizer);

const monthEnd = (day: Day) =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0))
    .toISOString()
    .slice(0, 10);

export function seasonLine(today: Day) {
  const left = daysBetween(today, monthEnd(today)) + 1;
  return `${monthOf(today).toUpperCase()} · ${left} ${left === 1 ? 'DAY' : 'DAYS'} LEFT`;
}

const crossing = ({ mine, season }: Overview) =>
  mine.filter((card) => card.you.status === 'in' && card.startsOn < `${season.month}-01`);

export function newSeason(overview: Overview, seen: string | null) {
  const { season, tier } = overview;
  const from = season.droppedFrom;
  if (!from || seen === season.month) return null;
  const month = monthOf(`${season.month}-01`);
  const gap = TIERS[from] - totalKarma(overview);
  return {
    title: `${month} starts you in ${tierName(tier)}`,
    text: `Every season everyone drops a tier and starts on its number.${gap > 0 ? ` ${tierName(from)} is ${gap} away again.` : ''}`,
  };
}

export const hasStake = (overview: Overview) => overview.reserved > 0 && overview.mine.length > 0;

export function karmaStatus(overview: Overview, seasonShown: boolean) {
  const across = seasonShown ? crossing(overview) : [];
  const month = monthOf(`${overview.season.month}-01`);
  if (across.length === 1) {
    const [card] = across;
    return `${card.name} crosses the reset: its ${card.stake} stay staked and land in ${month}.`;
  }
  if (across.length > 1) {
    return `${across.length} arenas cross the reset: their stakes stay staked and land in ${month}.`;
  }
  return hasStake(overview)
    ? null
    : `You earn ${KARMA_PER_DAY} karma each day you train, in an arena or not.`;
}

const todayOrder = (card: Card) =>
  card.state === 'waiting'
    ? 2
    : card.you.status === 'out'
      ? 3
      : card.you.today === 'done' || card.state === 'judging'
        ? 1
        : 0;

export const yours = (mine: readonly Card[]) =>
  [...mine].sort((a, b) => todayOrder(a) - todayOrder(b) || a.startsOn.localeCompare(b.startsOn));

export const kindWord = ({ days, endless }: Pick<Card, 'days' | 'endless'>) =>
  endless ? 'LAST ONE STANDING' : days === 1 ? 'ONE DAY' : `${days} DAYS`;

export const initials = (nickname: string) =>
  nickname
    .replace(/[^a-z]/gi, '')
    .slice(0, 2)
    .toUpperCase();

const RESULT_DUE = 'WAITING FOR THE RESULT';

function todayWord(card: Pick<Detail, 'you' | 'state' | 'startsOn'>) {
  if (card.state === 'waiting') return `STARTS ${shortDate(card.startsOn).toUpperCase()}`;
  if (card.you.status === 'out') return 'YOU ARE OUT';
  if (card.state === 'judging') return RESULT_DUE;
  return card.you.today === 'done'
    ? 'DONE TODAY'
    : card.you.today === 'rest'
      ? 'REST DAY'
      : 'DUE TODAY';
}

const MAX_CELLS = 31;

export function cardView(card: Card, today: Day) {
  const playing = card.you.status === 'in' && card.state === 'running';
  const waiting = card.state === 'waiting';
  const day = card.state === 'judging' ? (card.day ?? lengthOf(card)) : (card.day ?? 0);
  const toGo = daysBetween(today, card.startsOn);
  const status = todayWord(card);
  const left = waiting
    ? `${card.joined} OF ${card.size} IN`
    : `${card.stillIn} OF ${card.joined} ${card.endless ? 'LEFT' : 'IN'}`;
  return {
    status,
    due: playing && card.you.today !== 'done' && card.you.today !== 'rest',
    done: playing && card.you.today === 'done',
    kind: kindWord(card),
    day: waiting ? toGo : day,
    of: waiting
      ? toGo === 1
        ? 'DAY TO GO'
        : 'DAYS TO GO'
      : card.endless
        ? 'DAYS'
        : `OF ${card.days}`,
    cells:
      card.endless || card.days > MAX_CELLS
        ? []
        : Array.from({ length: card.days }, (_, i) => ({
            on: i < day,
            fill: i < day - 1 || (i === day - 1 && card.you.today === 'done') ? 1 : 0,
          })),
    faces: card.faces.map(initials),
    more: Math.max(0, card.stillIn - (card.you.status === 'in' ? 1 : 0) - card.faces.length),
    left,
    label: `${card.name}, ${kindWord(card).toLowerCase()}, ${status.toLowerCase()}, ${left.toLowerCase()}, pot ${card.pot}`,
  };
}

export function listedRow(arena: Listing) {
  const kind = arena.endless ? '∞' : kindWord(arena);
  const { date, month } = dateParts(arena.startsOn);
  return {
    sub: `${date} ${month} · ${kind} · ${arena.joined} OF ${arena.size} IN`,
    label: `${arena.name}, ${kindWord(arena).toLowerCase()}. Starts ${longDate(arena.startsOn)}, ${arena.joined} of ${arena.size} in. Stake ${arena.stake}`,
  };
}

export function finishedRow({ count, lasted, karma }: Overview['finished']) {
  return {
    sub: `${count} SO FAR · LASTED ${lasted}`,
    num: signed(karma),
    label: `Finished arenas: ${count} so far, lasted ${lasted} to the end, ${signed(karma)} karma`,
  };
}

export function outWords(detail: Pick<Detail, 'people' | 'day'>) {
  const me = detail.people.find((p) => p.you);
  return `You ${me?.left ? 'left on' : 'missed'} day ${me?.outDay ?? detail.day ?? 0}`;
}

export function pageStatus(detail: Detail) {
  if (detail.state === 'waiting') {
    return `STARTS ${shortDate(detail.startsOn).toUpperCase()} · ${detail.joined} OF ${detail.size} JOINED`;
  }
  if (detail.state === 'judging') {
    return detail.endless ? RESULT_DUE : `DAY ${detail.days} OF ${detail.days} · ${RESULT_DUE}`;
  }
  const n = detail.day ?? 0;
  const day = detail.endless
    ? `DAY ${n} · CHALLENGE DAY ${n > 0 ? challengeDay(detail, n) : 0}`
    : `DAY ${n} OF ${detail.days}`;
  return `${day} · ${todayWord(detail)}`;
}

export function quitWords(detail: Detail) {
  if (detail.canCancel) {
    return {
      command: 'cancel',
      label: 'Cancel the arena',
      title: 'Cancel this arena?',
      text: 'Nobody does it, and everyone who joined gets their stake back.',
      action: 'Cancel arena',
    } as const;
  }
  return {
    command: 'leave',
    label: 'Leave the arena',
    title: 'Leave this arena?',
    text:
      detail.state !== 'waiting'
        ? `Once it has started, leaving puts you out and your ${detail.stake} stay in the pot.`
        : organizes(detail)
          ? `You get your ${detail.stake} back. It has started in some time zones, so it goes on without you.`
          : `You get your ${detail.stake} back.`,
    action: 'Leave',
  } as const;
}

const STARTED = {
  leave:
    'It started before you left, so leaving now puts you out and your stake stays in the pot. Leave again if you still want to.',
  cancel: 'Too late to cancel: it has already started in some time zones.',
};

export const pageRefused = (command: unknown, refusal: Refusal) =>
  refusal.problem === 'started' && (command === 'leave' || command === 'cancel')
    ? STARTED[command]
    : refusalText(refusal);

export function potWords(detail: Detail) {
  const { stake, joined, stillIn, pot } = detail;
  if (detail.state === 'waiting') {
    const who = joined === 1 ? '1 person has' : `${joined} people have`;
    return `${who} put in ${stake} each so far. Everyone who joins adds ${stake}.`;
  }
  const put = `${joined} people put in ${stake} each.`;
  if (detail.endless) {
    return `${put} The last one still in takes all ${pot}. If more are still in after ${longDate(lastDay(detail))}, they split it.`;
  }
  if (stillIn === 1) return `${put} Everyone else is out, so the last one in takes all ${pot}.`;
  const each = stillIn > 0 ? Math.floor(pot / stillIn) : 0;
  if (detail.you.status === 'out' || detail.state === 'judging') {
    return `${put} The ${stillIn} still in split it at the end: ${each} each if nobody else drops.`;
  }
  if (stillIn === joined) return `${put} If nobody drops, everyone keeps their ${stake}.`;
  return `${put} If it ended today, the ${stillIn} still in would get ${each} each: their ${stake} back and ${each - stake} more.`;
}

export function waitingRules(
  detail: Pick<Detail, 'startsOn' | 'stake' | 'public'>,
): { icon: AndroidSymbol; text: string }[] {
  return [
    {
      icon: 'event',
      text: `Starts ${longDate(detail.startsOn)}. People can join until day 1 ends, and still have to do day 1.`,
    },
    {
      icon: detail.public ? 'public' : 'link',
      text: detail.public
        ? 'Anyone can find it under Public arenas and join. The link opens it too.'
        : 'Private: only people with the link can find it and join.',
    },
    {
      icon: 'group',
      text: `Fewer than 2 by the end of day 1 and it is cancelled: everyone gets their ${detail.stake} back.`,
    },
    {
      icon: 'undo',
      text: `Leave before the start and you keep your ${detail.stake}. After it, leaving puts you out and your stake stays in the pot.`,
    },
  ];
}

const personOrder = (person: Person) =>
  person.status === 'out' ? 2 : person.today === 'done' ? 0 : 1;

export function people(detail: Pick<Detail, 'state' | 'people' | 'stake' | 'day'>) {
  const waiting = detail.state === 'waiting';
  const sorted = waiting
    ? detail.people
    : [...detail.people].sort(
        (a, b) => personOrder(a) - personOrder(b) || (b.outDay ?? 0) - (a.outDay ?? 0),
      );
  return sorted.map((person, i) => {
    const put = `PUT IN ${detail.stake}`;
    const sub = waiting
      ? person.organizer
        ? `STARTED IT · ${put}`
        : put
      : person.status === 'out'
        ? `${person.left ? 'LEFT' : 'OUT'} ON DAY ${person.outDay ?? detail.day ?? 0}`
        : detail.state === 'judging'
          ? 'STILL IN'
          : person.today === 'done'
            ? `DAY ${detail.day ?? 0} DONE`
            : person.today === 'rest'
              ? 'REST DAY'
              : 'NOT YET TODAY';
    return {
      key: `${i}:${person.name}`,
      name: person.you ? `${person.name} (you)` : person.name,
      initials: person.alias ? null : initials(person.name),
      alias: person.alias,
      tier: person.tier,
      you: person.you,
      out: person.status === 'out',
      sub,
      label: `${person.you ? 'You' : person.name}, ${tierName(person.tier)}. ${sub.toLowerCase()}`,
    };
  });
}
