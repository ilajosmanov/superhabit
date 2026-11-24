import type { AndroidSymbol } from 'expo-symbols';
import {
  MAX_STAKE,
  MIN_STAKE,
  TIERS,
  type Card,
  type Detail,
  type Invite,
  type Overview,
  type Person,
  type Refusal,
  type Result,
  type Tier,
} from './contract';
import { toEntry, type CatalogEntry } from '@/challenges/catalog';
import { addDays, dateParts, daysBetween, type Day } from '@/lib/day';
import { capitalise } from '@/lib/text';
import { MAX_DAYS, readChallengePlan, type Challenge } from '@/workout/plan/plan';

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

const monthOf = (day: Day) => MONTHS[Number(day.slice(5, 7)) - 1];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export const ordinal = (n: number) =>
  n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));

export function longDate(day: Day) {
  const date = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${monthOf(day)}`;
}

export function dateWords(day: Day) {
  const { weekday, date } = dateParts(day);
  return `${capitalise(weekday.toLowerCase())} ${date} ${monthOf(day)}`;
}

export function shortDate(day: Day) {
  const { weekday, date, month } = dateParts(day);
  return `${capitalise(weekday.toLowerCase())} ${date} ${capitalise(month.toLowerCase())}`;
}

export const tierName = (tier: Tier) => capitalise(tier);

export function nextTier(karma: number): string {
  if (karma >= TIERS.gold) return 'TOP TIER';
  if (karma >= TIERS.silver) return `${TIERS.gold - karma} TO GOLD`;
  return `${TIERS.silver - karma} TO SILVER`;
}

// shortcut: a last-one-standing arena runs locally as a MAX_DAYS-long challenge, so its run ends there;
// raise the bound or end runs from the server's result if an arena ever lasts a year.
export const localDays = (days: number | null) => days ?? MAX_DAYS;

export function arenaChallenge(arena: {
  name: string;
  plan: unknown;
  days: number | null;
}): Challenge | null {
  const days = localDays(arena.days);
  const plan = readChallengePlan(arena.plan, days, false);
  return plan && { name: arena.name, days, dailyTotal: false, restartOnMiss: false, ...plan };
}

export function entryOf(arena: {
  id: string;
  name: string;
  plan: unknown;
  days: number | null;
}): CatalogEntry | null {
  const challenge = arenaChallenge(arena);
  return challenge && toEntry(arena.id, challenge);
}

export const stepNames = (entry: CatalogEntry | null) =>
  entry ? [...new Set(entry.steps.map((step) => step.name))].join(', ') : '';

export type Pickable = { entry: CatalogEntry; plan: unknown };

export const stakeFor = (free: number, wanted = 50) =>
  Math.max(MIN_STAKE, Math.floor(Math.min(free, wanted, MAX_STAKE) / 5) * 5);

export const freeKarma = ({ karma, locked }: Pick<Overview, 'karma' | 'locked'>) =>
  Math.max(0, karma - locked);

export function rematch(from: Detail, free: number) {
  const entry = entryOf(from);
  const pick: Pickable | null = entry && { entry, plan: from.plan };
  return { pick, days: from.days, stake: stakeFor(free, from.stake), size: from.size };
}

export const LATEST_START = 60;

export function startOpen(today: Day, day: Day) {
  const ahead = daysBetween(today, day);
  return ahead >= 0 && ahead <= LATEST_START;
}

export const joinOpen = (detail: Pick<Detail, 'state' | 'day'>) =>
  detail.state === 'waiting' || (detail.state === 'running' && detail.day === 1);

export const endsOn = (arena: { startsOn: Day; days: number | null }) =>
  arena.days === null ? null : addDays(arena.startsOn, arena.days - 1);

export function seasonLine({ month, endsOn: last }: Overview['season'], today: Day) {
  const left = daysBetween(today, last) + 1;
  return `${monthOf(`${month}-01`).toUpperCase()} · ${plural(left, 'DAY', 'DAYS')} LEFT`;
}

const crossing = ({ mine, season }: Overview) =>
  mine.filter(
    (card) => card.stake > 0 && card.you.status === 'in' && card.startsOn < `${season.month}-01`,
  );

export function newSeason(overview: Overview, seen: string | null) {
  const { season, tier, karma } = overview;
  const from = season.droppedFrom;
  if (!from || seen === season.month) return null;
  const month = monthOf(`${season.month}-01`);
  const gap = TIERS[from] - karma;
  return {
    title: `${month} starts you in ${tierName(tier)}`,
    text: `Every season everyone drops a tier and starts on its number.${gap > 0 ? ` ${tierName(from)} is ${gap} away again.` : ''}`,
  };
}

export function karmaStatus(overview: Overview, seasonShown: boolean) {
  const staked = overview.mine.filter((card) => card.you.status === 'in' && card.stake > 0);
  const across = seasonShown ? crossing(overview) : [];
  const month = monthOf(`${overview.season.month}-01`);
  if (across.length === 1) {
    const [card] = across;
    return `${card.name} crosses the reset: its ${card.stake} stay staked and land in ${month}.`;
  }
  if (across.length > 1) {
    return `${across.length} arenas cross the reset: their stakes stay staked and land in ${month}.`;
  }
  if (overview.locked === 0 || staked.length === 0) {
    return 'You earn 10 karma each day you train, in an arena or not.';
  }
  if (staked.length === 1) return `${overview.locked} of it is staked in ${staked[0].name}.`;
  return `${overview.locked} of it is in ${staked.length} arenas.`;
}

const todayOrder = (card: Card) =>
  card.you.status === 'out' ? 2 : card.you.today === 'done' || card.state === 'judging' ? 1 : 0;

export const running = (mine: readonly Card[]) =>
  mine.filter((card) => card.state !== 'waiting').sort((a, b) => todayOrder(a) - todayOrder(b));

export const comingUp = (mine: readonly Card[]) =>
  mine
    .filter((card) => card.state === 'waiting')
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));

export const kindWord = (days: number | null) =>
  days === null ? 'LAST ONE STANDING' : days === 1 ? 'ONE DAY' : `${days} DAYS`;

const DELETED = 'Deleted account';

export const initials = (nickname: string | null) =>
  (nickname ?? '')
    .replace(/[^a-z]/gi, '')
    .slice(0, 2)
    .toUpperCase();

const RESULT_DUE = 'WAITING FOR THE RESULT';

export function todayWord(card: Pick<Detail, 'you' | 'state'>) {
  if (card.you.status === 'out') return 'YOU ARE OUT';
  if (card.state === 'judging') return RESULT_DUE;
  return card.you.today === 'done' ? 'DONE TODAY' : 'DUE TODAY';
}

export function cardView(card: Card) {
  const playing = card.you.status === 'in' && card.state === 'running';
  const day = card.state === 'judging' ? (card.days ?? card.day ?? 0) : (card.day ?? 0);
  const status = todayWord(card);
  const left = `${card.stillIn} OF ${card.joined} ${card.days === null ? 'LEFT' : 'IN'}`;
  return {
    status,
    due: playing && card.you.today !== 'done',
    done: playing && card.you.today === 'done',
    kind: kindWord(card.days),
    day,
    of: card.days === null ? 'DAYS' : `OF ${card.days}`,
    cells:
      card.days === null
        ? []
        : Array.from({ length: card.days }, (_, i) => ({
            on: i < day,
            fill: i < day - 1 || (i === day - 1 && card.you.today === 'done') ? 1 : 0,
          })),
    faces: card.faces.map(initials),
    more: Math.max(0, card.stillIn - card.faces.length),
    left,
    label: `${card.name}, ${kindWord(card.days).toLowerCase()}, ${status.toLowerCase()}, ${left.toLowerCase()}, pot ${card.pot}`,
  };
}

export function comingUpRow(card: Card) {
  const sub = `${shortDate(card.startsOn).toUpperCase()} · ${card.joined} OF ${card.size} IN`;
  return {
    sub,
    label: `${card.name}. Starts ${longDate(card.startsOn)}, ${card.joined} of ${card.size} in. Stake ${card.stake}`,
  };
}

export function finishedRow({ count, lasted, karma }: Overview['finished']) {
  return {
    sub: `${count} SO FAR · LASTED ${lasted}`,
    num: signed(karma),
    label: `Finished arenas: ${count} so far, lasted ${lasted} to the end, ${signed(karma)} karma`,
  };
}

export function pageStatus(detail: Detail) {
  if (detail.state === 'waiting') {
    return `STARTS ${shortDate(detail.startsOn).toUpperCase()} · ${detail.joined} OF ${detail.size} JOINED`;
  }
  if (detail.state === 'judging') {
    return detail.days === null
      ? RESULT_DUE
      : `DAY ${detail.days} OF ${detail.days} · ${RESULT_DUE}`;
  }
  const day =
    detail.days === null ? `DAY ${detail.day ?? 0}` : `DAY ${detail.day ?? 0} OF ${detail.days}`;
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
      detail.state === 'waiting'
        ? `You get your ${detail.stake} back. You can join again until day 1 ends.`
        : `Leaving counts as a missed day: you are out${detail.stake > 0 ? ` and your ${detail.stake} stay in the pot` : ''}.`,
    action: 'Leave',
  } as const;
}

export function potWords(detail: Detail) {
  const { stake, joined, stillIn, pot, days } = detail;
  if (stake === 0) {
    return 'Nobody put in karma: this one is only about lasting.';
  }
  if (detail.state === 'waiting') {
    const who = joined === 1 ? '1 person has' : `${joined} people have`;
    return `${who} put in ${stake} each so far. Everyone who joins adds ${stake}.`;
  }
  const put = `${joined} people put in ${stake} each.`;
  if (days === null) return `${put} The last one still in takes all ${pot}.`;
  const each = stillIn > 0 ? Math.floor(pot / stillIn) : 0;
  if (detail.you.status === 'out' || detail.state === 'judging') {
    return `${put} The ${stillIn} still in split it at the end: ${each} each if nobody else drops.`;
  }
  if (stillIn === joined) return `${put} If nobody drops, everyone keeps their ${stake}.`;
  return `${put} If it ended today, the ${stillIn} still in would get ${each} each: their ${stake} back and ${each - stake} more.`;
}

export function waitingRules(
  detail: Pick<Detail, 'startsOn' | 'stake'>,
): { icon: AndroidSymbol; text: string }[] {
  const back =
    detail.stake > 0 ? `everyone gets their ${detail.stake} back` : 'nobody loses anything';
  return [
    {
      icon: 'event',
      text: `Starts ${longDate(detail.startsOn)}. People can join until day 1 ends, and still have to do day 1.`,
    },
    { icon: 'share', text: 'Until then, anyone who joined can invite people with the link.' },
    { icon: 'group', text: `Fewer than 2 by the end of day 1 and it is cancelled: ${back}.` },
    {
      icon: 'undo',
      text:
        detail.stake > 0
          ? `Leave before the start and you keep your ${detail.stake}. After it, leaving counts as a missed day.`
          : 'Leave any time. After the start, leaving counts as a missed day.',
    },
  ];
}

const personOrder = (person: Person) =>
  person.status === 'out' ? 2 : person.today === 'done' ? 0 : 1;

export function people(detail: Detail) {
  const waiting = detail.state === 'waiting';
  const sorted = waiting
    ? detail.people
    : [...detail.people].sort(
        (a, b) => personOrder(a) - personOrder(b) || (b.outDay ?? 0) - (a.outDay ?? 0),
      );
  return sorted.map((person, i) => {
    const put = detail.stake > 0 ? `PUT IN ${detail.stake}` : 'JOINED';
    const nickname = person.nickname ?? DELETED;
    const sub = waiting
      ? person.organizer
        ? `STARTED IT${detail.stake > 0 ? ` · ${put}` : ''}`
        : put
      : person.status === 'out'
        ? `OUT ON DAY ${person.outDay ?? detail.day ?? 0}`
        : detail.state === 'judging'
          ? 'STILL IN'
          : person.today === 'done'
            ? `DAY ${detail.day ?? 0} DONE`
            : 'NOT YET TODAY';
    return {
      key: person.nickname ?? `deleted:${i}`,
      name: person.you ? `${nickname} (you)` : nickname,
      initials: initials(person.nickname),
      tier: person.tier,
      you: person.you,
      out: person.status === 'out',
      sub,
      label: `${person.you ? 'You' : nickname}, ${tierName(person.tier)}. ${sub.toLowerCase()}`,
    };
  });
}

export function arenaSummary(o: {
  name: string;
  size: number;
  stake: number;
  days: number | null;
  startsOn: Day;
}) {
  const put = o.stake > 0 ? `put in ${o.stake} karma each` : 'put in nothing';
  const who = `Up to ${o.size} people ${put} and do ${o.name}`;
  if (o.days === 1) {
    return `${who} on ${dateWords(o.startsOn)}. Miss it and you are out. Everyone who does it splits the pot.`;
  }
  const from = `${who} every day from ${dateWords(o.startsOn)}`;
  const end = endsOn(o);
  return end === null
    ? `${from}. Miss a day and you are out. The last one still in takes the pot.`
    : `${from} to ${dateWords(end)}. Miss a day and you are out. Everyone still in at the end splits the pot.`;
}

export function lengthNote(days: number | null) {
  return days === null
    ? 'Last one standing: it goes on every day until only one person is left. They take the whole pot.'
    : days === 1
      ? 'One day: everyone who does the workout that day splits the pot.'
      : `Everyone still in after day ${days} splits the pot.`;
}

export function potLine(stake: number, size: number) {
  return stake > 0
    ? { line: `Up to ${stake * size} in the pot`, sub: `${size} × ${stake}, YOU INCLUDED` }
    : { line: 'Nothing at stake', sub: `${size} PEOPLE, YOU INCLUDED` };
}

const ANIMALS = [
  'Otter',
  'Heron',
  'Lynx',
  'Badger',
  'Fox',
  'Wren',
  'Marten',
  'Ibex',
  'Puffin',
  'Hare',
  'Gecko',
  'Bison',
];
const TIER_ORDER: Record<Tier, number> = { gold: 0, silver: 1, bronze: 2 };

export const anonymous = (tiers: readonly Tier[]) =>
  [...tiers]
    .sort((a, b) => TIER_ORDER[a] - TIER_ORDER[b])
    .map((tier, i) => ({
      name: `Anonymous ${ANIMALS[i % ANIMALS.length]}${i >= ANIMALS.length ? ` ${Math.floor(i / ANIMALS.length) + 1}` : ''}`,
      tier,
    }));

const LATE = ['started', 'full', 'karma', 'cancelled'] as const;

export function inviteView(invite: Invite, refused: Refusal | null = null) {
  const { stake, free, days } = invite;
  const problem = invite.problem ?? LATE.find((late) => late === refused) ?? null;
  const end = endsOn(invite);
  const { date, month } = dateParts(invite.startsOn);
  const weekday = shortDate(invite.startsOn).split(' ')[0];
  const rules: { icon: AndroidSymbol; text: string }[] = [
    stake > 0
      ? { icon: 'event_busy', text: `Miss a day and you are out. Your ${stake} go to the pot.` }
      : { icon: 'event_busy', text: 'Miss a day and you are out.' },
    end === null
      ? {
          icon: 'payments',
          text: 'It goes on every day until one is left. They take the whole pot.',
        }
      : {
          icon: 'payments',
          text: `Everyone still in on ${dateParts(end).date} ${monthOf(end)} splits the pot.${stake > 0 ? ` If nobody drops, everyone keeps their ${stake}.` : ''}`,
        },
  ];
  const notes: Record<NonNullable<Invite['problem']>, string> = {
    karma: `You need ${stake} karma. Every day you train adds 10.`,
    started: `This arena started on ${longDate(invite.startsOn)}. Joining closed then.`,
    full: 'This arena is full.',
    cancelled: 'This arena was called off.',
  };
  const join = stake > 0 ? `Join · stake ${stake}` : 'Join';
  return {
    facts: [
      problem === 'started'
        ? { label: 'STARTS', value: 'Started', unit: '' }
        : { label: 'STARTS', value: `${weekday} ${date}`, unit: month },
      days === null
        ? { label: 'LASTS', value: '∞', unit: 'TILL ONE IS LEFT' }
        : { label: 'LASTS', value: String(days), unit: days === 1 ? 'DAY' : 'DAYS' },
      { label: 'STAKE', value: String(stake), unit: `YOU HAVE ${free}` },
      { label: 'PEOPLE', value: String(invite.joined), unit: `OF ${invite.size}` },
    ],
    rules,
    people: anonymous(invite.tiers),
    note: problem
      ? notes[problem]
      : refused === 'busy'
        ? 'Something changed while you joined. Try again.'
        : null,
    open: problem === null,
    action: problem === null || problem === 'karma' ? join : 'Joining closed',
  };
}

const WAYS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

export type ResultPicture = 'cheer' | 'sit' | 'alone';

type ResultWords = {
  picture: ResultPicture;
  title: string;
  text: string;
  when: string;
  num: string;
  top: string;
  bottom: string;
};

export const won = (result: Result) =>
  result.state === 'ended' &&
  result.winners > 0 &&
  (result.days === null ? result.place === 1 : result.outDay === null);

const LASTING_ONLY = 'Nobody put in karma: this one was only about lasting.';

const everyoneLasted = ({ days, winners, size, payout, stake }: Result) =>
  days !== null && winners === size && payout === stake;

function lostWords(result: Result) {
  const { stake, pot, size, days, winners } = result;
  const staked = stake > 0;
  const day = result.outDay ?? 0;
  if (winners === 0) {
    return {
      title: 'Nobody lasted',
      text: `You missed day ${day}, and by the end so had everyone else.${staked ? ` The pot of ${pot} goes nowhere.` : ''}`,
    };
  }
  const yours = staked ? `, your ${stake} with it` : '';
  const rest =
    days !== null
      ? `${winners} of ${size} lasted to the end${staked ? ` and split the pot${yours}` : ''}`
      : winners === 1
        ? staked
          ? `The last one standing took the pot${yours}`
          : 'The last one standing won'
        : `The last ${winners} went out on the same day and ${staked ? `split the pot${yours}` : 'shared the win'}`;
  return { title: 'It ended without you', text: `You missed day ${day}. ${rest}.` };
}

function wonText(result: Result) {
  const { stake, pot, size, days, winners, outDay } = result;
  const staked = stake > 0;
  if (days === null) {
    return winners === 1
      ? {
          title: 'You are the last one standing',
          text: `${size} started and you outlasted them all. ${staked ? `The pot of ${pot} is yours.` : LASTING_ONLY}`,
        }
      : {
          title: 'You went out last, together',
          text: `The last ${winners} of you all missed day ${outDay ?? 0}, so ${staked ? `you split the pot of ${pot}` : 'you share the win'}.`,
        };
  }
  const ways = winners <= 10 ? WAYS[winners] : String(winners);
  const leftover = pot - Math.floor(pot / Math.max(1, winners)) * winners;
  return {
    title: days === 1 ? 'You did it' : `You lasted all ${days} days`,
    text: `${winners} of ${size} made it. ${staked ? `The pot of ${pot} splits ${ways} ways${leftover > 0 ? `; ${leftover} is left over and goes nowhere` : ''}.` : LASTING_ONLY}`,
  };
}

export function resultWords(result: Result): ResultWords {
  const { stake, payout, size, days } = result;
  const when =
    result.state === 'cancelled'
      ? `CANCELLED ${shortDate(result.endedOn).toUpperCase()}`
      : `ENDED ${shortDate(result.endedOn).toUpperCase()}`;
  const back = { num: String(stake), top: 'BACK TO YOU', bottom: 'YOUR STAKE' };
  if (result.state === 'cancelled') {
    return {
      picture: 'alone',
      title: size < 2 ? 'Nobody else came' : 'Called off',
      text:
        size < 2
          ? 'An arena needs 2 people by its start. Only you had joined, so it is off.'
          : 'It was called off before the start. Nobody lost anything.',
      when,
      ...back,
    };
  }
  if (!won(result)) {
    return {
      picture: 'sit',
      ...lostWords(result),
      when,
      num: signed(-stake),
      top: 'KARMA',
      bottom: `LOST ON DAY ${result.outDay ?? 0}`,
    };
  }
  if (everyoneLasted(result)) {
    return {
      picture: 'cheer',
      title: 'Everyone made it',
      text: `All ${size} ${days === 1 ? 'did it' : `lasted ${days} days`}. Nobody dropped, so nothing changes hands: everyone keeps their stake.`,
      when,
      ...back,
    };
  }
  return {
    picture: 'cheer',
    ...wonText(result),
    when,
    ...(stake > 0
      ? {
          num: String(payout),
          top: 'KARMA TO YOU',
          bottom: `${signed(payout - stake)} ON YOUR ${stake}`,
        }
      : { num: '0', top: 'KARMA', bottom: 'NOTHING WAS STAKED' }),
  };
}

export function historyRow(result: Result, exercises: string) {
  const { days, size, outDay, place, payout, stake, winners } = result;
  const what = `${exercises.toUpperCase()} · ${days === null ? `${size} PEOPLE` : kindWord(days)}`;
  const win = won(result);
  const how =
    result.state === 'cancelled'
      ? size < 2
        ? 'CANCELLED · NOBODY ELSE CAME'
        : 'CANCELLED BEFORE THE START'
      : days === null
        ? `LAST ONE STANDING · ${win ? (winners > 1 ? 'SHARED THE WIN' : 'YOU WON') : `${ordinal(place ?? size).toUpperCase()} OF ${size}`}`
        : !win
          ? `OUT ON DAY ${outDay ?? 0}`
          : everyoneLasted(result)
            ? `LASTED · ALL ${size} MADE IT`
            : `LASTED · ${winners} OF ${size} MADE IT`;
  const num = signed(payout - stake);
  return {
    what,
    how,
    won: win,
    num,
    lost: payout < stake,
    label: `${result.name}. ${what.toLowerCase()}. ${how.toLowerCase()}. ${num} karma`,
  };
}

export function byMonth(rows: readonly Result[], today: Day) {
  const groups: { title: string; rows: Result[] }[] = [];
  for (const row of rows) {
    const year = row.endedOn.slice(0, 4);
    const title = `${monthOf(row.endedOn).toUpperCase()}${year === today.slice(0, 4) ? '' : ` ${year}`}`;
    const last = groups.at(-1);
    if (last?.title === title) last.rows.push(row);
    else groups.push({ title, rows: [row] });
  }
  return groups;
}
