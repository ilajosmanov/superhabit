import { useState } from 'react';
import { View } from 'react-native';

import { useToday } from '@/components/today';
import { DayLog } from '@/challenges/components/day-log';
import { SurpriseButton } from '@/challenges/components/surprise-button';
import { useSurprise } from '@/challenges/components/surprise-sheet';
import { useLibrary, useYourRuns } from '@/challenges/library-live';
import { dayLog } from '@/challenges/library-view';
import { AllDone, NothingPlanned, TodayList, Tomorrow } from '@/challenges/components/today-plan';
import { homeShows, todayPlan } from '@/challenges/today-plan';
import { CoachButton } from '@/coach/components/coach-button';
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
  const [picked, setPicked] = useState<Day | null>(null);
  const shown = picked !== null && picked >= first && picked <= today ? picked : today;
  const kind = streak.kind(shown);
  const rows = dayLog(library, shown, today);
  const plan = todayPlan(useYourRuns());
  const shows = homeShows(plan);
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
      title={shows === 'done' || shows === 'nothing' ? undefined : 'Home'}
      intro={intro}
      action={
        <View className="flex-row">
          <CoachButton />
          <SurpriseButton onPress={random} edge />
        </View>
      }
    >
      {shows === 'done' ? (
        <AllDone plan={plan} intro={intro} />
      ) : shows === 'nothing' ? (
        <NothingPlanned untrained={!streak.trained} />
      ) : shows === 'tomorrow' ? (
        <Tomorrow plan={plan} />
      ) : (
        <TodayList plan={plan} />
      )}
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
