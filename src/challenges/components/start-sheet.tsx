import { useState } from 'react';
import { Text } from 'react-native';

import { moveStart, type Draft } from '@/challenges/builder';
import { askToNotify } from '@/challenges/notifications';
import { PrimaryButton } from '@/components/primary-button';
import { Sheet } from '@/components/sheet';
import { useToday } from '@/components/today';
import { addDays, type Day } from '@/lib/day';

import { StartWhen } from './start-when';

const START_AHEAD = 60;

export function StartSheet({
  open,
  initial,
  restsFrom,
  onDismiss,
  onStart,
}: {
  open: boolean;
  initial: Draft;
  restsFrom?: Day;
  onDismiss: () => void;
  onStart: (draft: Draft, start: Day) => void;
}) {
  const today = useToday();
  const opening = () => (restsFrom ? moveStart(initial, restsFrom, today) : initial);
  const [draft, setDraft] = useState(opening);
  const [start, setStart] = useState(today);
  const [shown, setShown] = useState(open);
  if (shown !== open) {
    setShown(open);
    if (open) {
      setDraft(opening());
      setStart(today);
    }
  }
  return (
    <Sheet
      open={open}
      onDismiss={onDismiss}
      footer={
        <PrimaryButton
          label="Start"
          onPress={() => {
            askToNotify();
            if (start < today) onStart(moveStart(draft, start, today), today);
            else onStart(draft, start);
          }}
        />
      }
    >
      <Text
        accessibilityRole="header"
        className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
      >
        When do you start?
      </Text>
      <StartWhen
        today={today}
        last={addDays(today, START_AHEAD)}
        draft={draft}
        start={start}
        onChange={(next, to) => {
          setDraft(next);
          setStart(to);
        }}
      />
    </Sheet>
  );
}
