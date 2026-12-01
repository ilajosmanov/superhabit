import { useMachine } from '@xstate/react';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInCard } from '@/account/components/sign-in-card';
import { ArenaLimit } from '@/arenas/components/arena-limit';
import { ArenaNew } from '@/arenas/components/arena-new';
import { Unloaded } from '@/arenas/components/unloaded';
import { takeoverLine } from '@/arenas/arena-view';
import { newScreen } from '@/arenas/server';
import { shareArena } from '@/arenas/share';
import { useLeave } from '@/bootstrap/leave';
import { playedOn, soloRun, trainedOn } from '@/challenges/arena-match';
import { toEntry } from '@/challenges/catalog';
import { entryViews } from '@/challenges/components/exercise-stack';
import { StartWhen } from '@/challenges/components/start-when';
import { applyRests } from '@/challenges/library';
import { useLibrary, useYourRuns } from '@/challenges/library-live';
import { ownChallenges, readyMade } from '@/challenges/library-view';
import { askToNotify } from '@/challenges/notifications';
import { saveFailed } from '@/components/save-failed';
import { Screen } from '@/components/screen';
import { useToday } from '@/components/today';
import type { Challenge } from '@/workout/plan/plan';

const pickable = (list: readonly { id: string; version: Challenge }[]) =>
  list.map(({ id, version }) => ({ entry: toEntry(id, version), challenge: version }));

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
  const own = ownChallenges(library);
  const isOwn = (id: string) => own.some((one) => one.id === id);
  return (
    <ArenaNew
      today={today}
      built={picked ?? null}
      free={data.overview.free}
      own={pickable(own)}
      ready={pickable(readyMade(library))}
      again={data.again}
      views={entryViews}
      when={(block) => <StartWhen {...block} />}
      takeover={(pickId, playing, start) => {
        const on = isOwn(pickId) ? pickId : playedOn(library, running, playing, today, pickId);
        const solo = soloRun(running, on);
        return takeoverLine(solo, trainedOn(library, solo), start, today);
      }}
      busy={state.hasTag('busy')}
      readOnly={!state.hasTag('live')}
      refused={refused}
      failed={failed ?? problem}
      onPublish={(arena, schedule) => {
        if (isOwn(arena.challengeId) && !applyRests(arena.challengeId, schedule)) {
          return saveFailed();
        }
        askToNotify();
        send({ type: 'act', command: arena });
      }}
      onBuild={() => router.push({ pathname: '/create', params: { arena: 'new' } })}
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
