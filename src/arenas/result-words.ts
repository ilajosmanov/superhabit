import { kindWord, monthOf, signed } from './arena-view';
import { lastDay, type Result } from './contract';
import { shortDate, type Day } from '@/lib/day';

const WAYS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const ordinal = (n: number) =>
  n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));

type ResultPicture = 'cheer' | 'sit' | 'alone';

type ResultWords = {
  picture: ResultPicture;
  title: string;
  text: string;
  when: string;
  num: string;
  top: string;
  bottom: string;
};

const won = (result: Result) =>
  result.cancelled === null &&
  result.winners > 0 &&
  (result.outDay === null || (result.endless && result.place === 1));

const everyoneLasted = ({ endless, winners, size, payout, stake }: Result) =>
  !endless && winners === size && payout === stake;

function lostWords({ stake, pot, size, endless, winners, outDay, left }: Result) {
  const day = outDay ?? 0;
  if (winners === 0) {
    return {
      title: 'Nobody lasted',
      text: left
        ? `You left on day ${day}, and by the end everyone else was out too. The pot of ${pot} goes nowhere.`
        : `You missed day ${day}, and by the end so had everyone else. The pot of ${pot} goes nowhere.`,
    };
  }
  if (left) {
    return {
      title: 'It ended without you',
      text: `You left on day ${day}. Your ${stake} went to the pot.`,
    };
  }
  const rest = !endless
    ? winners === 1
      ? `1 of ${size} lasted to the end and took the pot, your ${stake} with it`
      : `${winners} of ${size} lasted to the end and split the pot, your ${stake} with it`
    : winners === 1
      ? `The last one standing took the pot, your ${stake} with it`
      : `The last ${winners} split the pot, your ${stake} with it`;
  return { title: 'It ended without you', text: `You missed day ${day}. ${rest}.` };
}

function wonText(result: Result) {
  const { pot, size, days, endless, winners, outDay } = result;
  if (endless || (winners === 1 && result.endedOn < lastDay(result))) {
    if (winners === 1) {
      return {
        title: 'You are the last one standing',
        text: `${size} started and you outlasted them all. The pot of ${pot} is yours.`,
      };
    }
    return outDay === null
      ? {
          title: 'You lasted to the end',
          text: `${winners} of ${size} were still in on the last day, so you split the pot of ${pot}.`,
        }
      : {
          title: 'You went out last, together',
          text: `The last ${winners} of you all missed day ${outDay}, so you split the pot of ${pot}.`,
        };
  }
  const ways = winners <= 10 ? WAYS[winners] : String(winners);
  return {
    title: days === 1 ? 'You did it' : `You lasted all ${days} days`,
    text:
      winners === 1
        ? `Only you made it, out of ${size}. The whole pot of ${pot} is yours.`
        : `${winners} of ${size} made it. The pot of ${pot} splits ${ways} ways.`,
  };
}

const CALLED_OFF = {
  you: {
    title: 'You called it off',
    text: 'You cancelled it before the start. Everyone got their stake back.',
    how: 'CANCELLED · YOU CALLED IT OFF',
  },
  organizer: {
    title: 'Called off',
    text: 'The person who started it called it off before the start. Nobody lost anything.',
    how: 'CANCELLED BEFORE THE START',
  },
  tooFew: {
    title: 'Only you were left',
    text: 'An arena needs at least 2 people. You were the only one in it, so it is off.',
    how: 'CANCELLED · ONLY YOU WERE LEFT',
  },
} as const;

export function resultWords(result: Result): ResultWords {
  const { stake, payout, size, days } = result;
  const when = `${result.cancelled ? 'CANCELLED' : 'ENDED'} ${shortDate(result.endedOn).toUpperCase()}`;
  const back = { num: String(stake), top: 'BACK TO YOU', bottom: 'YOUR STAKE' };
  if (result.cancelled) {
    const { title, text } = CALLED_OFF[result.cancelled];
    return { picture: 'alone', title, text, when, ...back };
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
    num: String(payout),
    top: 'KARMA TO YOU',
    bottom: `${signed(payout - stake)} ON YOUR ${stake}`,
  };
}

export function historyRow(result: Result, exercises: string) {
  const { size, outDay, left, place, payout, stake, winners } = result;
  const what = `${exercises.toUpperCase()} · ${result.endless ? `${size} PEOPLE` : kindWord(result)}`;
  const win = won(result);
  const how = result.cancelled
    ? CALLED_OFF[result.cancelled].how
    : result.endless
      ? `LAST ONE STANDING · ${win ? (winners > 1 ? 'SHARED THE WIN' : 'YOU WON') : `${ordinal(place ?? size).toUpperCase()} OF ${size}`}`
      : !win
        ? `${left ? 'LEFT' : 'OUT'} ON DAY ${outDay ?? 0}`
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
