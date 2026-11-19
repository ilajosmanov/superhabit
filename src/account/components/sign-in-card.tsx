import { useMachine } from '@xstate/react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { signIn } from '@/account/sign-in';
import type { Account } from '@/storage/account';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';

/**
 * Google sign-in in place, at the top of Profile and instead of League's board: why, and Google's button.
 * `signedOut`: you signed out, or the server ended a Google session, and this asks to sign in again. Once signed in, the shared
 * snapshot's account changes and the screen drops the card.
 */
export function SignInCard({
  signedOut,
  onReplace,
}: {
  signedOut: boolean;
  /** Sign in over another Google account's data: startup clears it and keeps `next`. */
  onReplace: (next: Account) => void;
}) {
  const colors = useColors();
  const [state, send] = useMachine(
    signIn.provide({
      actions: { replace: ({ context }) => context.asking && onReplace(context.asking.next) },
    }),
  );
  const busy = !state.matches('idle');
  const { error, asking } = state.context;
  return (
    <View className="gap-4 rounded-3xl border border-line p-5">
      <Text className="font-sans text-base leading-normal text-chalk">
        {signedOut
          ? 'Signed out. Everything stays on this phone; sign in to sync it again.'
          : 'Your progress lives on this phone. Sign in with Google to join the League; on Pro, it follows you to any phone.'}
      </Text>
      {error && (
        <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
          <Icon name={error === 'offline' ? 'wifi_off' : 'error'} size={20} color={colors.warn} />
          <Text className="flex-1 font-sans text-sm text-chalk">
            {error === 'offline'
              ? 'No internet. Signing in needs it.'
              : "Couldn't sign in. Try again."}
          </Text>
        </View>
      )}
      <GoogleButton busy={busy} onPress={() => send({ type: 'press' })} />
      {state.matches('asking') && asking && (
        <ConfirmDialog
          title={`Sign in as ${asking.next.name}?`}
          text={`${asking.replacing}'s workouts and challenges will be removed from this phone. What isn't synced yet is lost; the rest comes back to them on Pro.`}
          action="Sign in"
          cancel="Keep them"
          onConfirm={() => send({ type: 'replace' })}
          onCancel={() => send({ type: 'keepTheirs' })}
        />
      )}
    </View>
  );
}

/**
 * Google's dark button as its branding asks: the G mark, Roboto Medium, #131314 fill, #8E918F hairline;
 * full width, like our primary.
 */
function GoogleButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  return (
    <View
      className="h-15 overflow-hidden rounded-full"
      style={{ borderWidth: 1, borderColor: '#8E918F', opacity: busy ? 0.7 : 1 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPress={onPress}
        android_ripple={{ color: 'rgba(227,227,227,0.12)' }}
        className="flex-1 flex-row items-center justify-center gap-3 ios:active:opacity-70"
        style={{ backgroundColor: '#131314' }}
      >
        {busy ? <ActivityIndicator size="small" color="#E3E3E3" /> : <GoogleMark />}
        <Text style={{ fontFamily: 'Roboto', fontWeight: '500', fontSize: 17, color: '#E3E3E3' }}>
          {busy ? 'Signing in…' : 'Continue with Google'}
        </Text>
      </Pressable>
    </View>
  );
}

/** Google's G, its four colours as published. */
function GoogleMark() {
  return (
    <Svg width={22} height={22} viewBox="0 0 48 48">
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}
