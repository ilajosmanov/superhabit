import { useMachine } from '@xstate/react';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { useWelcomed } from '@/arenas/arenas-live';
import { publicScreen } from '@/arenas/server';
import type { ScreenEvents } from '@/arenas/server-machine';
import { seeWelcome } from '@/arenas/store';
import { saveFailed } from '@/components/save-failed';
import { Screen } from '@/components/screen';

import { ArenasWelcome, PublicRows } from './arenas-tab';
import { failureText, Unloaded } from './unloaded';

export function PublicArenas({ screen, signIn }: { screen: ScreenEvents; signIn: ReactNode }) {
  const welcomed = useWelcomed();
  const [state, send] = useMachine(publicScreen, { input: { key: '', screen } });
  const { data, problem, pulled } = state.context;
  const settled = !state.matches('loading') && !state.matches('failing');
  if (!welcomed) {
    return (
      <ArenasWelcome
        onStart={null}
        onLater={() => {
          if (!seeWelcome()) saveFailed();
        }}
      />
    );
  }
  if (!data) {
    return (
      <Unloaded
        problem={settled ? problem : null}
        waiting="Finding public arenas"
        label="ARENAS"
        onRetry={() => send({ type: 'retry' })}
      />
    );
  }
  return (
    <Screen
      label="ARENAS"
      refresh={{ refreshing: pulled, onRefresh: () => send({ type: 'retry' }) }}
    >
      {problem && (
        <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-warn">
          {failureText(problem)}
        </Text>
      )}
      <PublicRows listed={data.listed} />
      {signIn}
    </Screen>
  );
}
