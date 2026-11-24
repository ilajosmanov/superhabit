import { useMachine } from '@xstate/react';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';

import { freeKarma } from '@/arenas/arena-view';
import { ArenaNew } from '@/arenas/components/arena-new';
import { Unloaded } from '@/arenas/components/unloaded';
import { newScreen } from '@/arenas/server';
import { toEntry } from '@/challenges/catalog';
import { useLibrary } from '@/challenges/library-live';
import { ownChallenges } from '@/challenges/library-view';
import { useToday } from '@/components/today';
import { storedPlan } from '@/workout/plan/plan';

export default function NewArenaRoute() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const library = useLibrary();
  const today = useToday();
  const [state, send] = useMachine(newScreen, {
    input: {
      key: from ?? '',
      screen: (event, listener) => navigation.addListener(event, listener),
      onDone: ({ arena }) => {
        if (arena) router.replace({ pathname: '/arena/[id]', params: { id: arena.id } });
      },
    },
  });
  const { data, problem, refused, failed } = state.context;
  if (!data) {
    return (
      <Unloaded
        problem={state.matches('loading') || state.matches('failing') ? null : problem}
        waiting="Counting your karma"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  // shortcut: only plain daily plans can be staked (the contract sends no daily-total flag and no
  // rest days to people who join); offer the rest once the arena carries them.
  const own = ownChallenges(library).flatMap(({ id, version }) =>
    version.dailyTotal || version.schedule
      ? []
      : [{ entry: toEntry(id, version), plan: storedPlan(version) }],
  );
  // shortcut: Build a new one opens the plain builder, which also starts the new challenge and leaves
  // for its page; come back to New arena to stake it. Return here with it picked if people get lost.
  return (
    <ArenaNew
      today={today}
      free={freeKarma(data.overview)}
      own={own}
      again={data.again}
      busy={!state.matches('shown')}
      refused={refused}
      failed={failed}
      onPublish={(arena) => send({ type: 'act', command: arena })}
      onBuild={() => router.push('/create')}
      onPro={() => router.push({ pathname: '/pro', params: { from: 'profile' } })}
      onClear={() => send({ type: 'clear' })}
    />
  );
}
