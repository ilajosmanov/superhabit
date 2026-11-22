import * as Sentry from '@sentry/react-native';
import { useMachine } from '@xstate/react';
import { useState } from 'react';
import { Share, Text, View } from 'react-native';

import { FAILURE_TEXT } from '@/account/call';
import { ADS_CHOICE, openPrivacyPolicy, SHARING_FACTS } from '@/account/components/sharing-facts';
import { adsAsked } from '@/account/install-facts';
import { adsShown, me, sharingShown } from '@/account/me';
import type { CloudVideos, Pro } from '@/account/store';
import { Avatar } from '@/components/avatar';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ProCard, STORE } from './pro-card';
import { ProfileFeedback } from './profile-feedback';
import { SignInCard } from './sign-in-card';
import { VideoBackupCard } from './video-backup-card';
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

const DELETE_PAGE = `${SERVER_URL.replace(/^https?:\/\//, '')}/delete`;

export function ProfileScreen({
  account,
  sharing: kept,
  ads: keptAds,
  pro,
  videos,
  leave,
  onTheme,
}: {
  account: Account;
  sharing: Sharing | null;
  ads: boolean;
  pro: Pro | null;
  videos: CloudVideos;
  leave: { deleted: () => void; replace: (next: Account) => void };
  onTheme: (choice: ThemeChoice) => void;
}) {
  const colors = useColors();
  const [state, send] = useMachine(me.provide({ actions: { deleted: leave.deleted } }));
  const { error, unsentNo } = state.context;
  const sharing = sharingShown(state, kept);
  const ads = adsShown(state, keptAds);
  const { anonymous } = account;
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
              <Sentry.Mask>
                <Text numberOfLines={1} className="font-sans text-2xl font-light text-chalk">
                  {account.name}
                </Text>
              </Sentry.Mask>
              <Text className="font-label text-xs tracking-widest text-muted">
                {account.signedOut ? 'SIGNED OUT' : 'SIGNED IN WITH GOOGLE'}
              </Text>
            </View>
          </View>
          {account.signedOut && <SignInCard signedOut onReplace={leave.replace} />}
        </View>
      )}
      <ProCard pro={pro} />
      <VideoBackupCard
        paid={pro !== null}
        signedIn={account.id !== LOCAL_ID && account.signedOut !== true}
        videos={videos}
      />
      <View className="gap-3 border-t border-line pt-4">
        <SwitchRow
          label="Train the coach"
          note={
            sharing
              ? 'The points of your reps help it see form better.'
              : 'The points of your reps stay on this phone.'
          }
          value={sharing}
          onChange={(on) => send({ type: 'share', kind: 'traces', on })}
          disabled={!state.matches('idle')}
        />
        {adsAsked && (
          <SwitchRow
            {...ADS_CHOICE}
            value={ads}
            onChange={(on) => send({ type: 'share', kind: 'ads', on })}
            disabled={!state.matches('idle')}
          />
        )}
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
          {...(state.context.change.kind === 'traces'
            ? {
                title: 'Train the coach?',
                text: SHARING_FACTS.map(({ title, text }) => `${title}: ${text}`).join('\n\n'),
                action: 'Count me in',
              }
            : {
                title: `${ADS_CHOICE.label}?`,
                text: `${ADS_CHOICE.note}\n\nTurn it off here at any time.`,
                action: 'Turn on',
              })}
          warn={false}
          onConfirm={() => send({ type: 'agree' })}
          onCancel={() => send({ type: 'cancel' })}
        />
      )}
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
                ? "Your workouts, challenges and videos go from this phone. Your account stays: on Pro, signing in brings back what's synced and backed up. Anything else is gone for good."
                : "Your workouts, challenges and videos go from this phone, and everything we hold about you goes from our server. It can't be undone.",
            !state.context.removing &&
              pro &&
              `Deleting doesn't cancel Pro: cancel it in ${STORE} first, or it keeps renewing.`,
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
