import { useMachine } from '@xstate/react';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Share, Text, View } from 'react-native';

import { FAILURE_TEXT, type CallFailure } from '@/account/call';
import { SERVER_URL } from '@/account/server';
import { arenaChallenge, joinOpen, pageStatus, quitWords } from '@/arenas/arena-view';
import { ArenaPageBody } from '@/arenas/components/arena-page';
import { ArenaQuit } from '@/arenas/components/arena-quit';
import { ArenaResult } from '@/arenas/components/arena-result';
import { Unloaded } from '@/arenas/components/unloaded';
import type { Detail, Refusal } from '@/arenas/contract';
import { pageScreen } from '@/arenas/server';
import { ChallengePreview } from '@/challenges/components/challenge-preview';
import { HoldToStart } from '@/challenges/components/hold-to-start';
import { JoinedChallenge } from '@/challenges/components/joined-challenge';
import { useLibrary } from '@/challenges/library-live';
import { arenaRun, type Joined } from '@/challenges/library-view';
import { doneToday, restingToday } from '@/challenges/run-view';
import { IconButton } from '@/components/icon-button';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { useToday } from '@/components/today';

const invite = (detail: Detail) =>
  void Share.share({ message: `Join me in ${detail.name}: ${SERVER_URL}/a/${detail.code}` });

const clipped = (joined: Joined, detail: Detail): Joined =>
  detail.days === null
    ? { ...joined, run: { ...joined.run, days: Math.max(7, joined.run.day) } }
    : joined;

export default function ArenaRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const library = useLibrary();
  const today = useToday();
  const [state, send] = useMachine(pageScreen, {
    input: {
      key: id,
      screen: (event, listener) => navigation.addListener(event, listener),
      onDone: () => router.back(),
    },
  });
  const { data: detail, problem, failed, refused } = state.context;
  if (!detail) {
    return (
      <Unloaded
        problem={state.matches('loading') || state.matches('failing') ? null : problem}
        waiting="Opening the arena"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  if (detail.result) {
    return (
      <ArenaResult
        result={detail.result}
        onDone={() => router.back()}
        onAgain={() => router.replace({ pathname: '/arena/new', params: { from: detail.id } })}
      />
    );
  }
  return (
    <ArenaPageView
      detail={detail}
      joined={
        detail.state === 'running' && detail.you.status === 'in'
          ? arenaRun(library, detail.id, today)
          : null
      }
      busy={!state.matches('shown')}
      failed={failed}
      refused={refused}
      onQuit={() => send({ type: 'act', command: quitWords(detail).command })}
      onStart={(runId) => router.push({ pathname: '/workout/[id]', params: { id: runId } })}
    />
  );
}

function ArenaPageView({
  detail,
  joined,
  busy,
  failed,
  refused,
  onQuit,
  onStart,
}: {
  detail: Detail;
  joined: Joined | null;
  busy: boolean;
  failed: CallFailure | null;
  refused: Refusal | null;
  onQuit: () => void;
  onStart: (runId: string) => void;
}) {
  const waiting = detail.state === 'waiting';
  const out = detail.you.status === 'out';
  const live = waiting || detail.state === 'running';
  const challenge = waiting ? arenaChallenge(detail) : null;
  return (
    <Screen
      title={detail.name}
      footer={
        live &&
        !out && (
          <View className="gap-3">
            {failed && <Text className="font-sans text-sm text-warn">{FAILURE_TEXT[failed]}</Text>}
            {refused === 'started' && (
              <Text className="font-sans text-sm text-warn">
                Too late to cancel: it has already started in some time zones.
              </Text>
            )}
            <View className="flex-row gap-3">
              <ArenaQuit detail={detail} onQuit={onQuit} />
              <View className="flex-1">
                {waiting ? (
                  <PrimaryButton
                    label="Invite people"
                    disabled={busy}
                    onPress={() => invite(detail)}
                  />
                ) : joined && restingToday(joined.run) ? (
                  <View className="h-15 items-center justify-center">
                    <Text className="font-sans text-base text-muted">
                      Rest day · no workout due
                    </Text>
                  </View>
                ) : joined ? (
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
                  onPress={() => invite(detail)}
                />
              )
            : undefined,
        }}
      />
      <ArenaPageBody detail={detail}>
        {joined ? (
          <JoinedChallenge
            key={`${joined.run.id}:${joined.run.from}`}
            joined={clipped(joined, detail)}
            status={pageStatus(detail)}
          />
        ) : (
          challenge && <ChallengePreview challenge={challenge} />
        )}
      </ArenaPageBody>
    </Screen>
  );
}
