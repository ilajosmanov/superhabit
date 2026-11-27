import { Text, View } from 'react-native';

import { moveStart, type Draft } from '@/challenges/builder';
import { StartDay } from './start-day';
import { addDays, dayLabel, type Day } from '@/lib/day';
import { trainingDays } from '@/workout/plan/schedule';

import { RunCalendar } from './run-calendar';

const mono = 'font-label text-xs tracking-widest text-muted';

type StartWhenProps = {
  today: Day;
  last: Day;
  draft: Draft;
  start: Day;
  endsBy?: Day;
  onChange: (draft: Draft, start: Day) => void;
};

export function StartWhen({ today, last, draft, start, endsBy, onChange }: StartWhenProps) {
  const days = `${draft.days} ${draft.days === 1 ? 'DAY' : 'DAYS'} · ${trainingDays(draft)} TRAINING`;
  return (
    <>
      <StartDay
        today={today}
        last={last}
        start={start}
        onPick={(to) => onChange(moveStart(draft, start, to), to)}
      />
      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className={mono}>
            {endsBy
              ? `ENDS BY ${dayLabel(endsBy)}`
              : `ENDS ${dayLabel(addDays(start, draft.days - 1))}`}
          </Text>
          <Text className={mono}>{endsBy ? '∞ DAYS' : days}</Text>
        </View>
        <RunCalendar draft={draft} start={start} onChange={(next) => onChange(next, start)} />
        <Text className="font-sans text-sm text-muted">
          Tap a date to rest that day, or a weekday to rest on it every week.
        </Text>
      </View>
    </>
  );
}
