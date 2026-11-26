import { useMachine } from '@xstate/react';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInCard } from '@/account/components/sign-in-card';
import { ArenaLimit } from '@/arenas/components/arena-limit';
import { ArenaNew } from '@/arenas/components/arena-new';
import { Unloaded } from '@/arenas/components/unloaded';
import { newScreen } from '@/arenas/server';
import { shareArena } from '@/arenas/share';
import { useLeave } from '@/bootstrap/leave';
import { toEntry, type CatalogEntry } from '@/challenges/catalog';
import { ExerciseStack, StepsView } from '@/challenges/components/exercise-stack';
import { useLibrary, useYourRuns } from '@/challenges/library-live';
import { ownChallenges, readyMade, type Library, type Yours } from '@/challenges/library-view';
import { Screen } from '@/components/screen';
import { useToday } from '@/components/today';
import type { Challenge } from '@/workout/plan/plan';

const restartNote = (one: Yours) =>
  one.challenge && one.arenaId === null && one.run.day > 1
    ? [
        [
          one.challengeId,
          `You're on day ${one.run.day}. The arena starts it over at day 1.`,
        ] as const,
      ]
    : [];

const pickable = (
  list: readonly { id: string; version: Challenge }[],
  notes: ReadonlyMap<string, string>,
) =>
  list.map(({ id, version }) => ({
    entry: toEntry(id, version),
    challenge: version,
    note: notes.get(id),
  }));

const views = {
  stack: (entry: CatalogEntry) => (
    <ExerciseStack exercises={entry.steps.map((step) => step.exercise)} />
  ),
  steps: (entry: CatalogEntry) => <StepsView entry={entry} />,
};

const choices = (library: Library, running: readonly Yours[]) => {
  const notes = new Map(running.flatMap(restartNote));
  return {
    own: pickable(ownChallenges(library), notes),
    ready: pickable(readyMade(library), notes),
  };
};

function NewArena() {
  const { from, picked } = useLocalSearchParams<{ from?: string; picked?: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const library = useLibrary();
  const running = useYourRuns();
  const today = useToday();
  const { paid } = useAccount();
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
  if (!paid && data.overview.organizing) {
    return (
      <Screen title="New arena">
        <ArenaLimit onClose={() => router.back()} />
      </Screen>
    );
  }
  const { own, ready } = choices(library, running);
  return (
    <ArenaNew
      today={today}
      built={picked ?? null}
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
      onBuild={(start) => router.push({ pathname: '/create', params: { arena: start } })}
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
