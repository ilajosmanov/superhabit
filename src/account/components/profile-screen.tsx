import { useMachine } from '@xstate/react';
import { useState } from 'react';
import { Share, Text, View } from 'react-native';

import { FAILURE_TEXT } from '@/account/call';
import { openPrivacyPolicy, SHARING_FACTS } from '@/account/components/sharing-facts';
import { me, sharingShown } from '@/account/me';
import type { Pro } from '@/account/store';
import { Avatar } from '@/components/avatar';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ProCard } from './pro-card';
import { ProfileFeedback } from './profile-feedback';
import { SignInCard } from './sign-in-card';
import { SERVER_URL } from '@/account/server';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { Segments } from '@/components/segments';
import { SwitchRow } from '@/components/switch-row';
import { TextButton } from '@/components/text-button';
import { LOCAL_ID, type Account } from '@/storage/account';
import type { Sharing } from '@/storage/consent';
import { THEME_CHOICES, themeChoice, type ThemeChoice } from '@/storage/theme-choice';
import { capitalise } from '@/lib/text';
import { useColors } from '@/components/colors';

/** Where the web deletion page is, as people would type it. */
const DELETE_PAGE = `${SERVER_URL.replace(/^https?:\/\//, '')}/delete`;

/**
 * Profile (board 23): Google sign-in, the Pro card (34d), sharing, theme and account controls.
 * Sign out keeps everything on the phone and offers sign-in again. Signed out of Google, Remove from
 * this phone leaves the server account intact. Anonymous users see Delete my data and get a deletion
 * code once Share creates a server account. Startup (`leave`) handles clearing or replacing local data.
 */
export function ProfileScreen({
  account,
  sharing: kept,
  pro,
  leave,
  onTheme,
}: {
  account: Account;
  /** Your answer to sharing, as this phone keeps it (the shared snapshot's). */
  sharing: Sharing | null;
  /** Your Pro plan, null when free. */
  pro: Pro | null;
  leave: { deleted: () => void; replace: (next: Account) => void };
  /** Wears and keeps the theme picked here. */
  onTheme: (choice: ThemeChoice) => void;
}) {
  const colors = useColors();
  const [state, send] = useMachine(me.provide({ actions: { deleted: leave.deleted } }));
  const { error, unsentNo } = state.context;
  const sharing = sharingShown(state, kept);
  const { anonymous } = account;
  // Signed out of Google: only this phone's copy can go; the account is deleted once signed in.
  const removing = !anonymous && account.signedOut === true;
  const [theme, setTheme] = useState(themeChoice);
  return (
    <Screen label="REPREPGO" title="Profile">
      {anonymous ? (
        <SignInCard signedOut={false} onReplace={leave.replace} />
      ) : (
        <View className="gap-4">
          <View className="flex-row items-center gap-4">
            <Avatar name={account.name} image={account.image} />
            <View className="flex-1 gap-1">
              <Text numberOfLines={1} className="font-sans text-2xl font-light text-chalk">
                {account.name}
              </Text>
              <Text className="font-label text-xs tracking-widest text-muted">
                {account.signedOut ? 'SIGNED OUT' : 'SIGNED IN WITH GOOGLE'}
              </Text>
            </View>
          </View>
          {account.signedOut && <SignInCard signedOut onReplace={leave.replace} />}
        </View>
      )}
      <ProCard pro={pro} />
      <View className="gap-3 border-t border-line pt-4">
        <SwitchRow
          label="Train the coach"
          note={
            sharing
              ? 'The points of your reps help it see form better.'
              : 'Your videos stay on this phone.'
          }
          value={sharing}
          onChange={(on) => send({ type: 'share', on })}
          disabled={!state.matches('idle')}
        />
        {state.matches('idle') && error && <Problem text={FAILURE_TEXT[error]} />}
      </View>
      {anonymous && account.id !== LOCAL_ID && (
        <View className="items-start gap-2 border-t border-line pt-4">
          <Text className="font-sans text-base text-chalk">Your deletion code</Text>
          <Text selectable className="font-label text-sm text-chalk">
            {account.id}
          </Text>
          <Text className="font-sans text-sm text-muted">
            Use this code at {DELETE_PAGE} to delete your shared data from the web.
          </Text>
          <TextButton
            label="Share code"
            icon="share"
            onPress={() => void Share.share({ message: account.id })}
          />
        </View>
      )}
      <View className="gap-3 border-t border-line pt-4">
        <View className="gap-1">
          <Text className="font-sans text-base text-chalk">Theme</Text>
          <Text className="font-sans text-sm text-muted">
            {theme === 'system' ? 'Follows your phone. ' : ''}Workouts and videos stay dark.
          </Text>
        </View>
        <Segments
          choices={THEME_CHOICES}
          value={theme}
          label={capitalise}
          onChange={(choice) => {
            setTheme(choice);
            onTheme(choice);
          }}
        />
      </View>
      <View className="items-start border-t border-line pt-2">
        <ProfileFeedback />
        <TextButton label="Privacy policy" icon="policy" onPress={openPrivacyPolicy} />
        {/* One call at a time: while the switch's call runs, these wait too. */}
        {!anonymous && !account.signedOut && (
          <TextButton
            label="Sign out"
            icon="logout"
            disabled={!state.matches('idle')}
            onPress={() => send({ type: 'askSignOut' })}
          />
        )}
        <TextButton
          label={
            anonymous ? 'Delete my data' : removing ? 'Remove from this phone' : 'Delete account'
          }
          icon="delete"
          color={colors.warn}
          disabled={!state.matches('idle')}
          onPress={() => send({ type: 'askDelete' })}
        />
      </View>
      {state.matches('confirming') && (
        <ConfirmDialog
          title="Train the coach?"
          text={SHARING_FACTS.map(({ title, text }) => `${title}: ${text}`).join('\n\n')}
          action="Count me in"
          warn={false}
          onConfirm={() => send({ type: 'agree' })}
          onCancel={() => send({ type: 'cancel' })}
        />
      )}
      {/* The dialog stays while a call runs: the server may already have it. Its buttons are off then. */}
      {state.matches('signingOut') && (
        <ConfirmDialog
          title="Sign out?"
          text={[
            'Everything stays on this phone. Syncing stops until you sign in again.',
            error && FAILURE_TEXT[error],
          ]
            .filter(Boolean)
            .join('\n\n')}
          action={state.can({ type: 'signOut' }) ? 'Sign out' : 'Signing out…'}
          warn={false}
          disabled={!state.can({ type: 'signOut' })}
          onConfirm={() => send({ type: 'signOut' })}
          onCancel={() => send({ type: 'cancel' })}
        />
      )}
      {state.matches('deleting') && (
        <ConfirmDialog
          title={
            anonymous
              ? 'Delete your data?'
              : state.context.removing
                ? 'Remove from this phone?'
                : 'Delete your account?'
          }
          text={[
            account.id === LOCAL_ID
              ? "Your workouts, challenges and videos go from this phone. It can't be undone."
              : state.context.removing
                ? "Your workouts, challenges and videos go from this phone. Your account stays: on Pro, signing in brings back what's synced. Videos and anything not synced yet are gone for good."
                : "Your workouts, challenges and videos go from this phone, and everything we hold about you goes from our server. It can't be undone.",
            state.context.removing &&
              unsentNo &&
              "You turned Train the coach off, and our server hasn't heard yet: sign in first, or what you shared stays shared.",
            error && FAILURE_TEXT[error],
          ]
            .filter(Boolean)
            .join('\n\n')}
          action={
            !state.can({ type: 'delete' })
              ? 'Deleting…'
              : state.context.removing
                ? 'Remove'
                : 'Delete'
          }
          cancel="Keep it"
          disabled={!state.can({ type: 'delete' })}
          onConfirm={() => send({ type: 'delete' })}
          onCancel={() => send({ type: 'cancel' })}
        />
      )}
    </Screen>
  );
}

function Problem({ text }: { text: string }) {
  const colors = useColors();
  return (
    <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
      <Icon name="error" size={18} color={colors.warn} />
      <Text className="flex-1 font-sans text-sm text-chalk">{text}</Text>
    </View>
  );
}
