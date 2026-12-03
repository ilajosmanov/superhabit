import * as Sentry from '@sentry/react-native';
import { useMachine } from '@xstate/react';
import { useState, type ReactNode } from 'react';
import { Share, Text, View } from 'react-native';

import { FAILURE_TEXT } from '@/account/call';
import { ADS_CHOICE, openPrivacyPolicy, SHARING_FACTS } from '@/account/components/sharing-facts';
import { adsAsked } from '@/account/install-facts';
import { adsShown, me, sharingShown } from '@/account/me';
import type { CloudVideos, Pro } from '@/account/store';
import { Avatar } from '@/components/avatar';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ProGroup, STORE } from './pro-group';
import { ProfileFeedback } from './profile-feedback';
import { SignInButton } from './sign-in-card';
import { ThemeSheet } from './theme-sheet';
import { VideosRow } from './videos-screen';
import { SERVER_URL } from '@/account/server';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { SettingsGroup, SettingsRow } from '@/components/settings';
import { Sheet } from '@/components/sheet';
import { TextButton } from '@/components/text-button';
import { Toggle } from '@/components/toggle';
import { LOCAL_ID, type Account } from '@/storage/account';
import type { Sharing } from '@/storage/consent';
import { themeChoice, type ThemeChoice } from '@/storage/theme-choice';
import { useColors } from '@/components/colors';
import { capitalise } from '@/lib/text';

const DELETE_PAGE = `${SERVER_URL.replace(/^https?:\/\//, '')}/delete`;

export function ProfileScreen({
  account,
  sharing: kept,
  ads: keptAds,
  pro,
  videos,
  leave,
  onTheme,
  reminders,
}: {
  account: Account;
  sharing: Sharing | null;
  ads: boolean;
  pro: Pro | null;
  videos: CloudVideos;
  leave: { deleted: () => void; replace: (next: Account) => void };
  onTheme: (choice: ThemeChoice) => void;
  reminders: ReactNode;
}) {
  const [state, send] = useMachine(me.provide({ actions: { deleted: leave.deleted } }));
  const { error, unsentNo } = state.context;
  const sharing = sharingShown(state, kept);
  const ads = adsShown(state, keptAds);
  const { anonymous } = account;
  const removing = !anonymous && account.signedOut === true;
  const [theme, setTheme] = useState(themeChoice);
  const [picking, setPicking] = useState(false);
  const [showingCode, setShowingCode] = useState(false);
  const signedIn = !anonymous && !account.signedOut;
  const busy = !state.matches('idle') || picking || showingCode;
  return (
    <Screen label="REPREPGO">
      <View className="items-center gap-3 pt-2">
        <Avatar
          name={anonymous ? '?' : account.name}
          image={anonymous ? null : account.image}
          large
        />
        <View className="items-center gap-1.5">
          <Sentry.Mask>
            <Text
              numberOfLines={1}
              className="font-sans text-[28px] font-light tracking-tight text-chalk"
            >
              {anonymous ? 'On this phone' : account.name}
            </Text>
          </Sentry.Mask>
          <Text className="font-label text-xs tracking-widest text-muted">
            {anonymous
              ? 'NOT SIGNED IN'
              : account.signedOut
                ? 'SIGNED OUT'
                : 'SIGNED IN WITH GOOGLE'}
          </Text>
        </View>
      </View>
      {!signedIn && (
        <View className="-mt-4">
          <SignInButton onReplace={leave.replace} />
        </View>
      )}
      <ProGroup pro={pro} />
      <SettingsGroup
        label={'TRAINING'}
        footer={
          state.matches('idle') && error ? (
            <Problem text={FAILURE_TEXT[error]} />
          ) : sharing ? (
            'The points of your reps help it see form better.'
          ) : (
            'The points of your reps stay on this phone.'
          )
        }
      >
        <VideosRow
          paid={pro !== null}
          signedIn={account.id !== LOCAL_ID && account.signedOut !== true}
          videos={videos}
        />
        <SettingsRow
          icon="model_training"
          label={'Train the coach'}
          control={
            <Toggle
              label={'Train the coach'}
              value={sharing}
              onChange={(on) => send({ type: 'share', kind: 'traces', on })}
              disabled={busy}
            />
          }
        />
        {adsAsked && (
          <SettingsRow
            icon="campaign"
            label={ADS_CHOICE.label}
            control={
              <Toggle
                label={ADS_CHOICE.label}
                value={ads}
                onChange={(on) => send({ type: 'share', kind: 'ads', on })}
                disabled={busy}
              />
            }
          />
        )}
      </SettingsGroup>
      <SettingsGroup label={'APP'}>
        {reminders}
        <SettingsRow
          icon="contrast"
          label={'Theme'}
          value={capitalise(theme)}
          trail="open"
          onPress={() => setPicking(true)}
        />
      </SettingsGroup>
      <SettingsGroup label={'HELP'}>
        <ProfileFeedback />
        <SettingsRow
          icon="policy"
          label={'Privacy policy'}
          trail="away"
          onPress={openPrivacyPolicy}
        />
      </SettingsGroup>
      <SettingsGroup label={'ACCOUNT'}>
        {anonymous && account.id !== LOCAL_ID && (
          <SettingsRow
            icon="key"
            label={'Your deletion code'}
            trail="open"
            onPress={() => setShowingCode(true)}
          />
        )}
        {signedIn && (
          <SettingsRow
            icon="logout"
            label={'Remove from this phone'}
            disabled={busy}
            onPress={() => send({ type: 'askRemove' })}
          />
        )}
        <SettingsRow
          icon="delete"
          label={
            anonymous ? 'Delete my data' : removing ? 'Remove from this phone' : 'Delete account'
          }
          warn
          disabled={busy}
          onPress={() => send({ type: 'askDelete' })}
        />
      </SettingsGroup>
      <ThemeSheet
        open={picking}
        chosen={theme}
        onDismiss={() => setPicking(false)}
        onChoose={(choice) => {
          onTheme(choice);
          setTheme(choice);
        }}
      />
      <Sheet open={showingCode} onDismiss={() => setShowingCode(false)}>
        <View className="items-start gap-3">
          <Text
            accessibilityRole="header"
            className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
          >
            {'Your deletion code'}
          </Text>
          <Text selectable className="font-label text-sm text-chalk">
            {account.id}
          </Text>
          <Text className="font-sans text-sm text-muted">
            {`Use this code at ${DELETE_PAGE} to delete your shared data from the web.`}
          </Text>
          <TextButton
            label={'Share code'}
            icon="share"
            onPress={() => void Share.share({ message: account.id })}
            start
          />
        </View>
      </Sheet>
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
                ? removeText(pro !== null, state.context.phoneOnly, state.context.signedOut)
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
            state.context.removing
              ? state.can({ type: 'delete' })
                ? 'Remove'
                : 'Removing…'
              : state.can({ type: 'delete' })
                ? 'Delete'
                : 'Deleting…'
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

const videoCount = (count: number) => (count === 1 ? '1 video' : `${count} videos`);

function removeText(paid: boolean, phoneOnly: number, signedOut: boolean) {
  const kept = paid
    ? 'Your workouts and backed-up videos stay in your account. Sign in to get them back.'
    : 'Your workouts stay in your account. Pro brings them back to a phone.';
  const lost =
    phoneOnly === 0
      ? null
      : paid
        ? `${videoCount(phoneOnly)} not backed up yet will be lost.`
        : `${videoCount(phoneOnly)} on this phone will be lost.`;
  return [kept, lost, signedOut && "Changes that haven't synced will be lost."]
    .filter(Boolean)
    .join(' ');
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
