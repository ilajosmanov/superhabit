import { useMachine } from '@xstate/react';
import { useState, type ReactNode } from 'react';
import { Redirect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInCard } from '@/account/components/sign-in-card';
import { arenaChallenge } from '@/arenas/arena-view';
import { ArenaPreview } from '@/arenas/components/arena-preview';
import { NicknameSheet } from '@/arenas/components/nickname-sheet';
import { Unloaded } from '@/arenas/components/unloaded';
import { inviteScreen } from '@/arenas/server';
import { useLeave } from '@/bootstrap/leave';
import { ChallengePreview } from '@/challenges/components/challenge-preview';

const GONE = 'This arena link no longer works.';

function JoinArena({ signIn }: { signIn: ReactNode }) {
  const { code } = useLocalSearchParams<{ code: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const [naming, setNaming] = useState(false);
  const [state, send] = useMachine(inviteScreen, {
    input: {
      key: code,
      screen: navigation,
      onDone: ({ arena }) => {
        if (arena) router.replace({ pathname: '/arena/[id]', params: { id: arena.id } });
      },
    },
  });
  const { data, problem, refused, failed, pulled } = state.context;
  const settled = !state.matches('loading') && !state.matches('failing');
  if (!data || refused?.problem === 'gone') {
    return (
      <Unloaded
        problem={settled ? problem : null}
        refused={settled ? refused : null}
        gone={GONE}
        waiting="Opening the arena"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  const { invite } = data;
  if (invite.member)
    return <Redirect href={{ pathname: '/arena/[id]', params: { id: invite.id } }} />;
  const challenge = arenaChallenge(invite);
  return (
    <>
      <ArenaPreview
        invite={invite}
        live={state.hasTag('live')}
        joining={state.hasTag('busy')}
        refused={refused}
        failed={failed ?? problem}
        refresh={{ refreshing: pulled, onRefresh: () => send({ type: 'retry' }) }}
        signIn={signIn}
        onJoin={() => send({ type: 'act', command: 'join' })}
        onNickname={() => setNaming(true)}
      >
        {challenge && <ChallengePreview challenge={challenge} />}
      </ArenaPreview>
      <NicknameSheet
        open={naming}
        onDismiss={() => setNaming(false)}
        onDone={() => {
          setNaming(false);
          send({ type: 'retry' });
        }}
      />
    </>
  );
}

export default function JoinArenaRoute() {
  const { account } = useAccount();
  const leave = useLeave();
  const signIn = <SignInCard signedOut={account.signedOut === true} onReplace={leave.replace} />;
  return <JoinArena key={account.id} signIn={signIn} />;
}
