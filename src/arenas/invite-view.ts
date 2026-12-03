import type { AndroidSymbol } from 'expo-symbols';

import { longDate, monthOf, refusalText } from './arena-view';
import { ENDLESS_DAYS, KARMA_PER_DAY, lastDay, type Invite, type Refusal } from './contract';
import { dateParts } from '@/lib/day';
import { capitalise } from '@/lib/text';

const LATE = ['started', 'full', 'karma', 'cancelled'] as const;

export function inviteView(invite: Invite, refused: Refusal | null = null) {
  const { stake, free, days, endless, problem } = invite;
  const told = LATE.some((late) => late === refused?.problem) ? null : refused;
  const end = lastDay(invite);
  const until = `${dateParts(end).date} ${monthOf(end)}`;
  const { weekday, date, month } = dateParts(invite.startsOn);
  const rules: { icon: AndroidSymbol; text: string }[] = [
    { icon: 'event_busy', text: `Miss a day and you are out. Your ${stake} go to the pot.` },
    endless
      ? {
          icon: 'payments',
          text: `The ${days}-day challenge repeats until one is still in, ${ENDLESS_DAYS} days at most (until ${until}). The last one standing takes the pot; if more are left, they split it.`,
        }
      : {
          icon: 'payments',
          text: `Once everyone else is out, the last one in takes the pot. Everyone still in on ${until} splits it; if nobody drops, everyone keeps their ${stake}.`,
        },
  ];
  const notes: Record<NonNullable<Invite['problem']>, string> = {
    signIn: 'Sign in with Google to join.',
    nickname: 'Pick a nickname to join. The others in the arena see it.',
    karma: `You need ${stake} free karma. Every day you train adds ${KARMA_PER_DAY}.`,
    started: `This arena started on ${longDate(invite.startsOn)}. Joining closed then.`,
    full: 'This arena is full.',
    cancelled: 'This arena was called off.',
  };
  const join = `Join · stake ${stake}`;
  const started = invite.state !== 'waiting';
  return {
    kicker: invite.public ? 'PUBLIC ARENA' : 'PRIVATE · BY LINK',
    facts: [
      started
        ? { label: 'STARTED', value: `Day ${invite.day ?? 1}`, unit: `${invite.stillIn} STILL IN` }
        : { label: 'STARTS', value: `${capitalise(weekday.toLowerCase())} ${date}`, unit: month },
      endless
        ? { label: 'LASTS', value: '∞', unit: 'LAST ONE STANDING' }
        : { label: 'LASTS', value: String(days), unit: days === 1 ? 'DAY' : 'DAYS' },
      { label: 'STAKE', value: String(stake), unit: `YOU HAVE ${free}` },
      { label: 'PEOPLE', value: String(invite.joined), unit: `OF ${invite.size}` },
    ],
    rules,
    note: problem ? notes[problem] : told && refusalText(told),
    signIn: problem === 'signIn',
    nickname: problem === 'nickname',
    open: problem === null,
    full: problem === 'full',
    action: problem === null || problem === 'karma' ? join : 'Joining closed',
  };
}
