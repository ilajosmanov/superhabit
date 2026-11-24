import { useState } from 'react';

import { useToday } from '@/components/today';
import { DayLog } from '@/challenges/components/day-log';
import { SurpriseButton } from '@/challenges/components/surprise-button';
import { useSurprise } from '@/challenges/components/surprise-sheet';
import { useLibrary, useYourRuns } from '@/challenges/library-live';
import { dayLog } from '@/challenges/library-view';
import { AllDone, NothingPlanned, TodayList } from '@/challenges/components/today-plan';
import { todayPlan } from '@/challenges/today-plan';
import { CoachCard } from '@/coach/components/coach-card';
import { useCoachEntry } from '@/coach/coach-live';
import { Screen } from '@/components/screen';
import { StreakPanel } from '@/streak/components/streak-panel';
import { dayWords, emptyDayWords, weeks } from '@/streak/components/streak-grid';
import { useStreak } from '@/streak/streak-live';
import { useVideos } from '@/challenges/videos-live';
import type { Day } from '@/lib/day';

export default function HomeScreen() {
  const library = useLibrary();
  const today = useToday();
  const streak = useStreak();
  const first = weeks(today)[0][0];
  const videos = useVideos();
  const surprise = useSurprise();
  const coach = useCoachEntry();
  const [picked, setPicked] = useState<Day | null>(null);
  const shown = picked !== null && picked >= first && picked <= today ? picked : today;
  const kind = streak.kind(shown);
  const rows = dayLog(library, shown, today);
  const plan = todayPlan(useYourRuns());
  const over = plan.rows.length > 0 && plan.left === 0 && plan.outdated.length === 0;
  const none = plan.rows.length === 0 && plan.outdated.length === 0 && !plan.tomorrow;
  const intro = !streak.trained
    ? "Do any set, and that day's square turns amber. Days in a row are your streak."
    : undefined;
  const random = () => {
    setPicked(null);
    surprise.pick();
  };
  return (
    <Screen
      label="REPREPGO"
      title={over || none ? undefined : 'Home'}
      intro={intro}
      action={<SurpriseButton onPress={random} edge />}
    >
      {over ? (
        <AllDone plan={plan} intro={intro} />
      ) : none ? (
        <NothingPlanned />
      ) : (
        <TodayList plan={plan} />
      )}
      {coach.kind === 'ready' && <CoachCard entry={coach} />}
      <StreakPanel
        streak={streak}
        today={today}
        picked={shown}
        onPick={(day) => setPicked(day === today ? null : day)}
      />
      <DayLog
        key={`${shown}:${rows.map(({ workoutId }) => workoutId).join()}`}
        label={dayWords(shown, kind, today)}
        rows={rows}
        videos={videos}
        empty={emptyDayWords(shown, kind, today)}
      />
      {surprise.sheet}
    </Screen>
  );
}
