import { useMachine } from '@xstate/react';
import { useNetworkState } from 'expo-network';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import type { CallFailure } from '@/account/call';
import {
  arenaChallenge,
  joinOpen,
  pageStatus,
  pageRefused,
  quitWords,
  trainsOn,
} from '@/arenas/arena-view';
import { ArenaPageBody } from '@/arenas/components/arena-page';
import { ArenaQuit } from '@/arenas/components/arena-quit';
import { ArenaResult } from '@/arenas/components/arena-result';
import { failureText, Unloaded } from '@/arenas/components/unloaded';
import type { Detail } from '@/arenas/contract';
import { pageScreen } from '@/arenas/server';
import { shareArena } from '@/arenas/share';
import { ChallengePreview } from '@/challenges/components/challenge-preview';
import { HoldToStart } from '@/challenges/components/hold-to-start';
import { JoinedChallenge } from '@/challenges/components/joined-challenge';
import { useLibrary } from '@/challenges/library-live';
import { arenaRun } from '@/challenges/library-view';
import { doneToday, restingToday } from '@/challenges/run-view';
import { IconButton } from '@/components/icon-button';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { useToday } from '@/components/today';

export default function ArenaRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const library = useLibrary();
  const today = useToday();
  const [state, send] = useMachine(pageScreen, {
    input: {
      key: id,
      screen: navigation,
      onDone: () => router.back(),
      onGone: () => router.back(),
    },
  });
  const { data: detail, problem, failed, refused, command } = state.context;
  const settled = !state.matches('loading') && !state.matches('failing');
  if (!detail) {
    return (
      <Unloaded
        problem={settled ? problem : null}
        refused={settled ? refused : null}
        waiting="Opening the arena"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  if (detail.result) {
    const failure = failed ?? problem;
    return (
      <ArenaResult
        result={detail.result}
        problem={failure && failureText(failure)}
        busy={!state.hasTag('live')}
        onDone={() => {
          send({ type: 'act', command: 'seen' });
          router.back();
        }}
        onAgain={() => {
          send({ type: 'act', command: 'seen' });
          router.replace({ pathname: '/arena/new', params: { from: detail.id } });
        }}
      />
    );
  }
  return (
    <ArenaPageView
      detail={detail}
      joined={trainsOn(detail, today) ? arenaRun(library, detail.id, today) : null}
      live={state.hasTag('live')}
      failed={failed ?? problem}
      refused={refused && pageRefused(command, refused)}
      onQuit={() => send({ type: 'act', command: quitWords(detail).command })}
      onStart={(runId) => router.push({ pathname: '/workout/[id]', params: { id: runId } })}
    />
  );
}

function ArenaPageView({
  detail,
  joined,
  live,
  failed,
  refused,
  onQuit,
  onStart,
}: {
  detail: Detail;
  joined: ReturnType<typeof arenaRun>;
  live: boolean;
  failed: CallFailure | null;
  refused: string | null;
  onQuit: () => void;
  onStart: (runId: string) => void;
}) {
  const offline = useNetworkState().isInternetReachable === false;
  const failure = offline ? 'offline' : failed;
  const waiting = detail.state === 'waiting';
  const out = detail.you.status === 'out';
  const ongoing = waiting || detail.state === 'running';
  const challenge = waiting ? arenaChallenge(detail) : null;
  return (
    <Screen
      title={detail.name}
      footer={
        ongoing &&
        !out && (
          <View className="gap-3">
            {failure && <Text className="font-sans text-sm text-warn">{failureText(failure)}</Text>}
            {refused && <Text className="font-sans text-sm text-warn">{refused}</Text>}
            <View className="flex-row gap-3">
              <ArenaQuit detail={detail} busy={!live} onQuit={onQuit} />
              <View className="flex-1">
                {waiting ? (
                  <PrimaryButton label="Invite people" onPress={() => shareArena(detail)} />
                ) : joined && restingToday(joined.run) ? (
                  <View className="h-15 items-center justify-center">
                    <Text className="font-sans text-base text-muted">
                      Rest day · no workout due
                    </Text>
                  </View>
                ) : joined && !offline ? (
                  <HoldToStart
                    again={doneToday(joined.run)}
                    onStart={() => onStart(joined.runId)}
                  />
                ) : null}
              </View>
            </View>
          </View>
        )
      }
    >
      <Stack.Screen
        options={{
          headerRight: joinOpen(detail)
            ? () => (
                <IconButton
                  icon="share"
                  label="Share the invite link"
                  onPress={() => shareArena(detail)}
                  edge
                />
              )
            : undefined,
        }}
      />
      <ArenaPageBody detail={detail}>
        {joined ? (
          <JoinedChallenge
            key={`${joined.run.id}:${joined.run.from}`}
            joined={joined}
            status={pageStatus(detail)}
          />
        ) : (
          challenge && <ChallengePreview challenge={challenge} />
        )}
      </ArenaPageBody>
    </Screen>
  );
}
