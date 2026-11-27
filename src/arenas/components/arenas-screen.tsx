import { useMachine } from '@xstate/react';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';

import { refusalText } from '@/arenas/arena-view';
import { tabScreen } from '@/arenas/server';
import type { ScreenEvents } from '@/arenas/server-machine';
import { useSeasonSeen, useWelcomed } from '@/arenas/arenas-live';
import { seeSeason, seeWelcome } from '@/arenas/store';
import type { CatalogEntry } from '@/challenges/catalog';
import { saveFailed } from '@/components/save-failed';
import type { Day } from '@/lib/day';

import { ArenaResult } from './arena-result';
import { ArenasTab, ArenasWelcome } from './arenas-tab';
import { ChallengePicker, type EntryViews } from './challenge-picker';
import { NicknameSheet } from './nickname-sheet';
import { failureText, Unloaded } from './unloaded';

export function ArenasScreen({
  screen,
  today,
  signIn,
  picks,
}: {
  screen: ScreenEvents;
  today: Day;
  signIn: ReactNode;
  picks: { own: readonly CatalogEntry[]; ready: readonly CatalogEntry[]; views: EntryViews };
}) {
  const router = useRouter();
  const [state, send] = useMachine(tabScreen, { input: { key: '', screen } });
  const [naming, setNaming] = useState(false);
  const [picking, setPicking] = useState(false);
  const picker = (
    <ChallengePicker
      open={picking}
      {...picks}
      onPick={(id) => {
        setPicking(false);
        router.push({ pathname: '/arena/new', params: { picked: id } });
      }}
      onBuild={() => {
        setPicking(false);
        router.push({ pathname: '/create', params: { arena: 'new' } });
      }}
      onDismiss={() => setPicking(false)}
    />
  );
  const seen = useSeasonSeen();
  const welcomed = useWelcomed();
  const { data, problem, refused, pulled, failed } = state.context;
  const settled = !state.matches('loading') && !state.matches('failing');
  const welcome = () => {
    if (!seeWelcome()) saveFailed();
  };
  const failure = failed ?? problem;
  const [result] = data?.results ?? [];
  const body = () => {
    if (!welcomed) {
      return <ArenasWelcome onContinue={welcome} />;
    }
    if (!data) {
      return (
        <Unloaded
          problem={settled ? problem : null}
          refused={settled ? refused : null}
          waiting="Finding your arenas"
          label="ARENAS"
          onRetry={() => send({ type: 'retry' })}
        />
      );
    }
    if (result) {
      return (
        <ArenaResult
          key={result.id}
          result={result}
          problem={failure && failureText(failure)}
          busy={!state.hasTag('live')}
          onDone={() => send({ type: 'act', command: { seen: result.id } })}
          onAgain={() => {
            send({ type: 'act', command: { seen: result.id } });
            router.push({ pathname: '/arena/new', params: { from: result.id } });
          }}
        />
      );
    }
    return (
      <>
        <ArenasTab
          overview={data}
          today={today}
          problem={refused ? refusalText(refused) : failure && failureText(failure)}
          refresh={{ refreshing: pulled, onRefresh: () => send({ type: 'retry' }) }}
          seasonSeen={seen}
          signIn={signIn}
          onNew={() => setPicking(true)}
          onSeeSeason={() => {
            if (!seeSeason(data.season.month)) saveFailed();
          }}
          onNickname={() => setNaming(true)}
        />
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
  };
  return (
    <>
      {body()}
      {picker}
    </>
  );
}
