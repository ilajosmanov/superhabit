import { useMachine } from '@xstate/react';
import type { ReactNode } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { useWelcomed } from '@/arenas/arenas-live';
import { publicScreen } from '@/arenas/server';
import type { ScreenEvents } from '@/arenas/server-machine';
import { seeWelcome } from '@/arenas/store';
import { KarmaScene } from '@/components/illustrations';
import { saveFailed } from '@/components/save-failed';
import { GUTTER, Screen } from '@/components/screen';

import { ArenasWelcome, PublicRows } from './arenas-tab';
import { failureText, Unloaded } from './unloaded';

export function PublicArenas({
  screen,
  signedOut,
  signIn,
}: {
  screen: ScreenEvents;
  signedOut: boolean;
  signIn: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const welcomed = useWelcomed();
  const [state, send] = useMachine(publicScreen, { input: { key: '', screen } });
  const { data, problem, pulled } = state.context;
  const settled = !state.matches('loading') && !state.matches('failing');
  if (!welcomed) {
    return (
      <ArenasWelcome
        onContinue={() => {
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
      footer={signIn}
    >
      <View className="gap-3 rounded-3xl border border-line bg-surface p-6">
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
          className="font-sans text-[28px] font-light leading-tight tracking-tight text-chalk"
        >
          {signedOut ? 'Sign in again to join an arena' : 'Sign in to join an arena'}
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          Put karma on a challenge with other people. Whoever is still in at the end splits the pot.
        </Text>
      </View>
      {problem && (
        <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-warn">
          {failureText(problem)}
        </Text>
      )}
      {data.listed.length > 0 ? (
        <PublicRows listed={data.listed} />
      ) : (
        <View className="items-center gap-4">
          <KarmaScene width={width - 2 * GUTTER} picture="alone" />
          <Text className="text-center font-sans text-base text-muted">
            No public arenas right now. Sign in and start the first one.
          </Text>
        </View>
      )}
    </Screen>
  );
}
