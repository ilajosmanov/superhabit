import { useMachine } from '@xstate/react';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInCard } from '@/account/components/sign-in-card';
import { ArenaNew } from '@/arenas/components/arena-new';
import { Unloaded } from '@/arenas/components/unloaded';
import { newScreen } from '@/arenas/server';
import { shareArena } from '@/arenas/share';
import { useLeave } from '@/bootstrap/leave';
import { toEntry, type CatalogEntry } from '@/challenges/catalog';
import { ExerciseStack, StepsView } from '@/challenges/components/exercise-stack';
import { useLibrary } from '@/challenges/library-live';
import { ownChallenges, readyMade, type Library } from '@/challenges/library-view';
import { Screen } from '@/components/screen';
import { useToday } from '@/components/today';
import type { Challenge } from '@/workout/plan/plan';

const pickable = (list: readonly { id: string; version: Challenge }[]) =>
  list.map(({ id, version }) => ({ entry: toEntry(id, version), challenge: version }));

const views = {
  stack: (entry: CatalogEntry) => (
    <ExerciseStack exercises={entry.steps.map((step) => step.exercise)} />
  ),
  steps: (entry: CatalogEntry) => <StepsView entry={entry} />,
};

const choices = (library: Library) => ({
  own: pickable(ownChallenges(library)),
  ready: pickable(readyMade(library)),
});

function NewArena() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const library = useLibrary();
  const today = useToday();
  const [state, send] = useMachine(newScreen, {
    input: {
      key: from ?? '',
      screen: navigation,
      onDone: ({ arena }) => {
        if (!arena) return;
        router.replace({ pathname: '/arena/[id]', params: { id: arena.id } });
        shareArena(arena);
      },
    },
  });
  const { data, problem, refused, failed } = state.context;
  const settled = !state.matches('loading') && !state.matches('failing');
  if (!data) {
    return (
      <Unloaded
        problem={settled ? problem : null}
        refused={settled ? refused : null}
        waiting="Counting your karma"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  const { own, ready } = choices(library);
  // shortcut: Build a new one opens the plain builder, which also starts the new challenge and leaves
  // for its page; come back to New arena to stake it. Return here with it picked if people get lost.
  return (
    <ArenaNew
      today={today}
      free={data.overview.free}
      own={own}
      ready={ready}
      again={data.again}
      views={views}
      busy={state.hasTag('busy')}
      readOnly={!state.hasTag('live')}
      refused={refused}
      failed={failed ?? problem}
      onPublish={(arena) => send({ type: 'act', command: arena })}
      onBuild={() => router.push('/create')}
      onPro={() => router.push({ pathname: '/pro', params: { from: 'profile' } })}
      onClear={() => send({ type: 'clear' })}
    />
  );
}

export default function NewArenaRoute() {
  const { account } = useAccount();
  const leave = useLeave();
  if (account.anonymous || account.signedOut) {
    return (
      <Screen title="New arena" intro="Starting an arena needs a Google account.">
        <SignInCard signedOut={account.signedOut === true} onReplace={leave.replace} />
      </Screen>
    );
  }
  return <NewArena key={account.id} />;
}
