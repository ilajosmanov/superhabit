import { useMachine } from '@xstate/react';
import { Redirect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';

import { arenaChallenge } from '@/arenas/arena-view';
import { ArenaPreview } from '@/arenas/components/arena-preview';
import { Unloaded } from '@/arenas/components/unloaded';
import { inviteScreen } from '@/arenas/server';
import { ChallengePreview } from '@/challenges/components/challenge-preview';

export default function JoinArenaRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const [state, send] = useMachine(inviteScreen, {
    input: {
      key: code,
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
        waiting="Opening the invite"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  const { invite } = data;
  if (invite.member)
    return <Redirect href={{ pathname: '/arena/[id]', params: { id: invite.id } }} />;
  const challenge = arenaChallenge(invite);
  return (
    <ArenaPreview
      invite={invite}
      busy={state.matches('acting') || state.matches('unsent') || state.matches('done')}
      refused={refused}
      failed={failed}
      onJoin={() => send({ type: 'act', command: 'join' })}
      onClear={() => send({ type: 'clear' })}
    >
      {challenge && <ChallengePreview challenge={challenge} />}
    </ArenaPreview>
  );
}
