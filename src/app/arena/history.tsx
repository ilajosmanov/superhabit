import { useMachine } from '@xstate/react';
import { useNavigation } from 'expo-router';

import { ArenaHistory } from '@/arenas/components/arena-history';
import { Unloaded } from '@/arenas/components/unloaded';
import { historyScreen } from '@/arenas/server';
import { useToday } from '@/components/today';

export default function ArenaHistoryRoute() {
  const navigation = useNavigation();
  const today = useToday();
  const [state, send] = useMachine(historyScreen, {
    input: { key: '', screen: (event, listener) => navigation.addListener(event, listener) },
  });
  const { data, problem } = state.context;
  if (!data) {
    return (
      <Unloaded
        problem={state.matches('loading') || state.matches('failing') ? null : problem}
        waiting="Finding your finished arenas"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  return <ArenaHistory history={data} today={today} />;
}
