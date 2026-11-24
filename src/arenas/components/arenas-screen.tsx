import { useMachine } from '@xstate/react';
import { useRouter } from 'expo-router';

import { FAILURE_TEXT } from '@/account/call';
import { tabScreen } from '@/arenas/server';
import type { ScreenEvents } from '@/arenas/server-machine';
import { useSeasonSeen } from '@/arenas/arenas-live';
import { seeSeason } from '@/arenas/store';
import { saveFailed } from '@/components/save-failed';
import type { Day } from '@/lib/day';

import { ArenaResult } from './arena-result';
import { ArenasTab } from './arenas-tab';
import { Unloaded } from './unloaded';

export function ArenasScreen({ screen, today }: { screen: ScreenEvents; today: Day }) {
  const router = useRouter();
  const [state, send] = useMachine(tabScreen, { input: { key: '', screen } });
  const seen = useSeasonSeen();
  const { data, problem, pulled, failed } = state.context;
  if (!data) {
    return (
      <Unloaded
        problem={state.matches('loading') || state.matches('failing') ? null : problem}
        waiting="Finding your arenas"
        label="ARENAS"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  const [result] = data.results;
  if (result) {
    return (
      <ArenaResult
        key={result.id}
        result={result}
        problem={failed && FAILURE_TEXT[failed]}
        onDone={() => send({ type: 'act', command: { seen: result.id } })}
        onAgain={() => {
          send({ type: 'act', command: { seen: result.id } });
          router.push({ pathname: '/arena/new', params: { from: result.id } });
        }}
      />
    );
  }
  return (
    <ArenasTab
      overview={data}
      today={today}
      problem={problem}
      refresh={{ refreshing: pulled, onRefresh: () => send({ type: 'retry' }) }}
      seasonSeen={seen}
      onSeeSeason={() => {
        if (!seeSeason(data.season.month)) saveFailed();
      }}
    />
  );
}
