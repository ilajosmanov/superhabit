import { useState } from 'react';
import { Text, View } from 'react-native';

import { DayStrip } from './day-strip';
import { HowItCounts } from './how-it-counts';
import { SessionPlan } from './session-plan';
import { WatchDay } from './watch-day';
import { planViewOf } from '@/challenges/plan-view';
import type { Joined } from '@/challenges/library-view';
import { doneToday, restingToday, todayWord } from '@/challenges/run-view';
import { isRestDay } from '@/workout/plan/schedule';
import { expand, sessionOn } from '@/workout/plan/plan';
import { useVideos } from '@/challenges/videos-live';
import { setShare } from '@/workout/plan/results';

export function JoinedChallenge({
  joined: { challenge, run, amounts },
  status: line,
}: {
  joined: Joined;
  status?: string;
}) {
  const videos = useVideos();
  const today = run.day - 1;
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked ?? Math.max(0, today);
  const day = amounts.at(selected);
  const shown = day?.version ?? challenge;
  const done = day?.done;
  const resolved = day
    ? day.session
    : isRestDay(challenge, selected + 1)
      ? null
      : sessionOn(challenge, selected + 1);
  const session = resolved && planViewOf(resolved);
  const steps = resolved && expand(resolved);
  const sets = steps?.filter((step) => step.exercise !== 'rest') ?? [];
  const next =
    selected === today && done ? done.findIndex((n, i) => setShare(sets[i].goal, n) < 1) : -1;

  const resting = restingToday(run);
  const status = todayWord(run);
  return (
    <>
      <View className="-mt-5 flex-row items-center gap-2">
        {!resting && !doneToday(run) && <View className="size-1.5 rounded-full bg-accent" />}
        <Text className="font-label text-xs tracking-widest text-muted">
          {line ??
            (run.startsIn
              ? `${run.days} DAYS · ${status}`
              : `DAY ${run.day} OF ${run.days} · ${status}`)}
        </Text>
      </View>

      <DayStrip run={run} selected={selected} onSelect={setPicked} />

      {!session ? (
        <View className="gap-2 rounded-3xl bg-surface p-6">
          <Text className="font-sans text-3xl font-light text-chalk">Rest day</Text>
          <Text className="font-sans text-base text-soft">
            No workout is due for this challenge. Your next training day continues the plan.
          </Text>
        </View>
      ) : (
        <SessionPlan
          plan={session}
          days={shown.days}
          scheduled={!!shown.schedule}
          day={done && { done, next }}
        />
      )}

      {day && steps && (
        <WatchDay
          key={day.sets.map(({ id }) => id).join()}
          label={`${selected === today ? 'TODAY' : `DAY ${selected + 1}`} · ${shown.dailyTotal ? 'EVERY TRY' : 'THE TRY THAT COUNTS'}`}
          sets={sets}
          done={day.done}
          steps={steps}
          kept={day.sets}
          videos={videos}
        />
      )}

      {session && <HowItCounts exercises={session.exercises} />}
    </>
  );
}
