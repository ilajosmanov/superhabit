import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Screen } from '@/components/screen';
import { BOARDS, READ_AT } from '@/leaderboard/__fixtures__/boards';
import { Standings } from '@/leaderboard/components/standings';
import { WeekResult } from '@/leaderboard/components/week-result';
import { YourPlace } from '@/leaderboard/components/your-place';

export default function LeaguePreview() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const board =
    Object.entries(BOARDS).find(([name]) => name === state)?.[1] ?? BOARDS['thirteenth-silver'];
  const [seen, setSeen] = useState(false);
  if (board.last && !seen) {
    return <WeekResult last={board.last} league={board.league} onSeen={() => setSeen(true)} />;
  }
  return (
    <Screen label="LEAGUE">
      <YourPlace board={board} readAt={READ_AT} bonus={0} streak={0} />
      <Standings board={board} hidden={board.visible !== true} />
    </Screen>
  );
}
