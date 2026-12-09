import '@/bootstrap/crash-reports';
import '@/bootstrap/appearance';
import '@/global.css';

import * as Sentry from '@sentry/react-native';
import { useMachine } from '@xstate/react';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  type ErrorBoundaryProps,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeOut } from 'react-native-reanimated';

import { CrashFeedback } from '@/bootstrap/components/crash-feedback';
import { startup } from '@/bootstrap/startup';
import { LeftOpen } from '@/bootstrap/left-open';
import { Leave } from '@/bootstrap/leave';
import { Today } from '@/components/today';
import { Welcome } from '@/bootstrap/components/welcome';
import { StreakProvider } from '@/streak/streak-live';
import { VideosProvider } from '@/challenges/videos-live';
import { LibraryProvider } from '@/challenges/library-live';
import { AccountProvider } from '@/account/account-live';
import { ArenasProvider } from '@/arenas/arenas-live';
import { CoachProvider } from '@/coach/coach-live';
import { DroppedBarScene } from '@/components/illustrations';
import { SnackbarProvider } from '@/components/snackbar';
import { PrimaryButton } from '@/components/primary-button';
import { GUTTER, pushedHeader, Screen } from '@/components/screen';
import { Waiting } from '@/components/waiting';
import { useStudio } from '@/storage/studio';
import { useColors } from '@/components/colors';
import { dark, light, type Colors } from '@/theme';
import { RecoverPrompt } from '@/workout/components/recover-prompt';

void SplashScreen.preventAutoHideAsync();

export const unstable_settings = { anchor: '(tabs)' };

const FADE_OUT = FadeOut.duration(300);

export default Sentry.wrap(RootLayout);

function RootLayout() {
  const colors = useColors();
  const [state, send] = useMachine(startup);
  const recovery = state.children.recovery;
  const pushed = pushedHeader(colors);
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.ground }}>
      <SnackbarProvider>
        {recovery && <RecoverPrompt recovery={recovery} />}
        {(state.matches('reading') || state.matches('recovering') || state.matches('ready')) && (
          <Leave
            value={{
              deleted: () => send({ type: 'deleted' }),
              replace: (next) => send({ type: 'replace', next }),
            }}
          >
            <LeftOpen value={state.context.open?.id ?? null}>
              <Today value={state.context.today}>
                <AccountProvider onError={(error) => send({ type: 'dataReady', error })}>
                  <CoachProvider>
                    <ArenasProvider onError={(error) => send({ type: 'dataReady', error })}>
                      <LibraryProvider onRead={(error) => send({ type: 'dataReady', error })}>
                        <StreakProvider>
                          <VideosProvider>
                            <DrizzleStudio />
                            <ThemeProvider value={navigationTheme(colors)}>
                              <Stack
                                screenOptions={{
                                  headerShown: false,
                                  contentStyle: { backgroundColor: colors.ground },
                                  animation: 'ios_from_right',
                                }}
                              >
                                <Stack.Screen name="challenge/[id]" options={pushed} />
                                <Stack.Screen name="arena/[id]" options={pushed} />
                                <Stack.Screen name="arena/new" options={pushed} />
                                <Stack.Screen name="arena/history" options={pushed} />
                                <Stack.Screen name="arena/join/[code]" options={pushed} />
                                <Stack.Screen name="create" options={pushed} />
                                <Stack.Screen name="profile/videos" options={pushed} />
                                <Stack.Screen name="coach" options={pushed} />
                                <Stack.Screen name="first-set" options={pushed} />
                                <Stack.Screen
                                  name="pro"
                                  options={{
                                    presentation: 'transparentModal',
                                    animation: 'none',
                                    contentStyle: { backgroundColor: 'transparent' },
                                  }}
                                />
                                <Stack.Screen
                                  name="workout/[id]"
                                  options={{ contentStyle: { backgroundColor: dark.ground } }}
                                />
                              </Stack>
                            </ThemeProvider>
                          </VideosProvider>
                        </StreakProvider>
                      </LibraryProvider>
                    </ArenasProvider>
                  </CoachProvider>
                </AccountProvider>
              </Today>
            </LeftOpen>
          </Leave>
        )}
        {state.context.splashHidden &&
          (
            ['forgetting', 'replacing', 'identifying', 'seeding', 'checking', 'reading'] as const
          ).some((step) => state.matches(step)) && (
            <Animated.View style={StyleSheet.absoluteFill} exiting={FADE_OUT}>
              <Waiting exercise="squat" text="Warming up" />
            </Animated.View>
          )}
        {state.matches('ready') && <Welcome />}
        {state.context.error !== '' && !state.matches('ready') && !recovery ? (
          <View style={StyleSheet.absoluteFill}>
            <Screen
              title="Couldn't open your data"
              intro={state.context.error}
              footer={
                <PrimaryButton
                  label={state.matches('failed') ? 'Retry' : 'Trying again…'}
                  disabled={!state.matches('failed')}
                  onPress={() => send({ type: 'retry' })}
                />
              }
            />
          </View>
        ) : null}

        <StatusBar style="auto" />
      </SnackbarProvider>
    </GestureHandlerRootView>
  );
}

export const ErrorBoundary = Sentry.wrapExpoRouterErrorBoundary(DroppedBar);

function DroppedBar({ retry }: ErrorBoundaryProps) {
  SplashScreen.hide();
  const { width } = useWindowDimensions();
  return (
    <>
      <Screen
        label="REPREPGO"
        footer={
          <View className="gap-2">
            <PrimaryButton label="Try again" onPress={() => void retry()} />
            <CrashFeedback />
          </View>
        }
      >
        <View className="gap-8 pt-2">
          <DroppedBarScene width={width - 2 * GUTTER} />
          <View className="gap-3">
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={1.3}
              className="font-sans text-5xl font-extralight leading-tight tracking-tighter text-chalk"
            >
              We dropped the bar
            </Text>
            <Text className="font-sans text-base leading-normal text-soft">
              Something broke on our side, not yours. Your sets are safe on this phone.
            </Text>
          </View>
        </View>
      </Screen>
      <StatusBar style="auto" />
    </>
  );
}

const navigationTheme = (colors: Colors) => {
  const base = colors === light ? DefaultTheme : DarkTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.mark,
      background: colors.ground,
      card: colors.ground,
      text: colors.chalk,
      border: colors.line,
      notification: colors.warn,
    },
  };
};

function DrizzleStudio() {
  useStudio();
  return null;
}
