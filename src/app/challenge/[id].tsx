import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { useAccount } from '@/account/account-live';
import { ArenaLimit } from '@/arenas/components/arena-limit';
import { organizesKept } from '@/arenas/server';
import { ChallengePreview } from '@/challenges/components/challenge-preview';
import { ArchiveButton, useArchive } from '@/challenges/components/archive-button';
import { HoldToStart } from '@/challenges/components/hold-to-start';
import { JoinedChallenge } from '@/challenges/components/joined-challenge';
import { LeaveButton } from '@/challenges/components/leave-button';
import { saveFailed } from '@/components/save-failed';
import { fromChallenge } from '@/challenges/builder';
import { StartSheet } from '@/challenges/components/start-sheet';
import { startRun } from '@/challenges/library';
import { useLibrary } from '@/challenges/library-live';
import { challengePage } from '@/challenges/library-view';
import { doneToday, restingToday, startsLine } from '@/challenges/run-view';
import { IconButton } from '@/components/icon-button';
import { sfSymbol } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { useToday } from '@/components/today';
import { useColors } from '@/components/colors';

export default function ChallengeDetailScreen() {
  const colors = useColors();
  const { id, run } = useLocalSearchParams<{ id: string; run?: string }>();
  const router = useRouter();
  const library = useLibrary();
  const day = useToday();
  const started = useRef<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [limited, setLimited] = useState(false);
  const { paid } = useAccount();
  const page = challengePage(library, id, day, run);
  const archiving = useArchive(id);
  if (!page) return <Screen title="Not found" />;

  const { challenge, joined, runId, arenaId } = page;
  const edit = () => router.push({ pathname: '/build', params: { id } });
  const toolbar = (
    <>
      <Stack.Screen
        options={
          Platform.OS === 'ios'
            ? {
                unstable_headerRightItems:
                  page.archivable || page.editable
                    ? () => [
                        ...(page.editable
                          ? [
                              {
                                type: 'button' as const,
                                label: 'Edit challenge',
                                icon: { type: 'sfSymbol' as const, name: sfSymbol('edit') },
                                onPress: edit,
                              },
                            ]
                          : []),
                        ...(page.archivable
                          ? [
                              {
                                type: 'button' as const,
                                label: 'Archive challenge',
                                icon: { type: 'sfSymbol' as const, name: sfSymbol('archive') },
                                onPress: archiving.ask,
                              },
                            ]
                          : []),
                      ]
                    : undefined,
              }
            : {
                headerRight:
                  page.archivable || page.editable
                    ? () => (
                        <View className="flex-row items-center">
                          {page.editable && (
                            <IconButton icon="edit" label="Edit challenge" onPress={edit} />
                          )}
                          {page.archivable && <ArchiveButton onPress={archiving.ask} />}
                        </View>
                      )
                    : undefined,
              }
        }
      />
      {archiving.dialog}
      {limited && <ArenaLimit onClose={() => setLimited(false)} />}
    </>
  );
  if (page.archived) {
    return (
      <Screen title={page.name}>
        {toolbar}
        <Text className="-mt-5 font-label text-xs tracking-widest text-muted">ARCHIVED</Text>
        <Text className="font-sans text-base text-soft">
          Your workouts are kept. To do this challenge again, create a new one.
        </Text>
        {challenge ? (
          <ChallengePreview challenge={challenge} />
        ) : (
          <Text className="font-sans text-base text-muted">
            Update the app to view its details.
          </Text>
        )}
      </Screen>
    );
  }
  if (!challenge) {
    return (
      <Screen title={page.name} footer={runId && !arenaId && <LeaveButton runId={runId} />}>
        {toolbar}
        <Text className="-mt-5 font-label text-xs tracking-widest text-muted">
          UPDATE THE APP TO DO THIS CHALLENGE
        </Text>
      </Screen>
    );
  }
  return (
    <Screen
      title={challenge.name}
      footer={
        <View className="flex-row gap-3">
          {!joined && page.suggested && (
            <IconButton
              icon="tune"
              label="Customize"
              fill={colors.line}
              diameter={60}
              onPress={() => router.push({ pathname: '/build', params: { copy: id } })}
            />
          )}
          {joined && !arenaId && <LeaveButton runId={joined.runId} />}
          {!page.inArena && (
            <IconButton
              icon="swords"
              label="Compete"
              fill={colors.line}
              diameter={60}
              onPress={() =>
                !paid && organizesKept()
                  ? setLimited(true)
                  : router.push({ pathname: '/arena/new', params: { picked: id } })
              }
            />
          )}
          <View className="flex-1">
            {arenaId ? (
              <PrimaryButton
                label="Open arena"
                onPress={() => router.push({ pathname: '/arena/[id]', params: { id: arenaId } })}
              />
            ) : joined?.run.startsIn ? (
              <View className="h-15 items-center justify-center">
                <Text className="font-sans text-base text-muted">
                  {startsLine(joined.run.startsIn)}
                </Text>
              </View>
            ) : joined && restingToday(joined.run) ? (
              <View className="h-15 items-center justify-center">
                <Text className="font-sans text-base text-muted">Rest day · no workout due</Text>
              </View>
            ) : joined ? (
              <HoldToStart
                again={doneToday(joined.run)}
                onStart={() =>
                  router.push({ pathname: '/workout/[id]', params: { id: joined.runId } })
                }
              />
            ) : (
              <>
                <PrimaryButton
                  label={page.lastStart ? 'Start again' : 'Join'}
                  onPress={() => setStarting(true)}
                />
                <StartSheet
                  open={starting}
                  initial={fromChallenge(challenge)}
                  restsFrom={page.lastStart ?? undefined}
                  onDismiss={() => setStarting(false)}
                  onStart={(draft, start) => {
                    const pending = started.current;
                    if (pending && !library.runs.some((r) => r.id === pending)) return;
                    const made = startRun(id, draft.schedule, start);
                    started.current = made?.runId ?? null;
                    setStarting(false);
                    if (!made) saveFailed();
                    else if (made.challengeId === id) router.setParams({ run: made.runId });
                    else
                      router.replace({
                        pathname: '/challenge/[id]',
                        params: { id: made.challengeId, run: made.runId },
                      });
                  }}
                />
              </>
            )}
          </View>
        </View>
      }
    >
      {toolbar}
      {joined ? (
        <JoinedChallenge
          key={`${joined.run.id}:${joined.run.from}:${joined.run.days}`}
          joined={joined}
        />
      ) : (
        <>
          <Text className="-mt-5 font-label text-xs tracking-widest text-muted">{page.status}</Text>
          {page.guidance && (
            <View className="gap-2">
              <Text className="font-label text-xs tracking-widest text-muted">
                {page.guidance.group.toUpperCase()}
              </Text>
              <Text className="font-sans text-base text-muted">{page.guidance.description}</Text>
            </View>
          )}
          <ChallengePreview challenge={challenge} />
        </>
      )}
    </Screen>
  );
}
