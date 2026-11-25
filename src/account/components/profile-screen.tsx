import * as Sentry from '@sentry/react-native';
import { useMachine } from '@xstate/react';
import { useState, type ReactNode } from 'react';
import { Share, Text, View } from 'react-native';
import { t } from 'i18next';

import { failureText } from '@/account/call';
import { adsChoice, openPrivacyPolicy, sharingFacts } from '@/account/components/sharing-facts';
import { adsAsked } from '@/account/install-facts';
import { adsShown, me, sharingShown } from '@/account/me';
import type { CloudVideos, Pro } from '@/account/store';
import { Avatar } from '@/components/avatar';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ProGroup, store } from './pro-group';
import { LanguageRow } from './language-row';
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
import type { Language } from '@/i18n/resources';
import { dark } from '@/theme';

const DELETE_PAGE = `${SERVER_URL.replace(/^https?:\/\//, '')}/delete`;

export function ProfileScreen({
  account,
  sharing: kept,
  ads: keptAds,
  pro,
  videos,
  leave,
  onTheme,
  language,
  voice,
}: {
  account: Account;
  sharing: Sharing | null;
  ads: boolean;
  pro: Pro | null;
  videos: CloudVideos;
  leave: { deleted: () => void; replace: (next: Account) => void };
  onTheme: (choice: ThemeChoice) => void;
  language: Language | null;
  voice: ReactNode;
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
  const onLight = useColors().ground !== dark.ground;
  return (
    <Screen label={t('account:profile.label')}>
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
              {anonymous ? t('account:profile.onThisPhone') : account.name}
            </Text>
          </Sentry.Mask>
          <Text className="font-label text-xs tracking-widest text-muted">
            {anonymous
              ? t('account:profile.notSignedIn')
              : account.signedOut
                ? t('account:profile.signedOut')
                : t('account:profile.signedIn')}
          </Text>
        </View>
      </View>
      {!signedIn && (
        <View className="-mt-4">
          <SignInButton light={onLight} onReplace={leave.replace} />
        </View>
      )}
      <ProGroup pro={pro} />
      <SettingsGroup
        label={t('account:profile.groups.training')}
        footer={
          state.matches('idle') && error ? (
            <Problem text={failureText(error)} />
          ) : sharing ? (
            t('account:profile.trainOn')
          ) : (
            t('account:profile.trainOff')
          )
        }
      >
        <VideosRow
          paid={pro !== null}
          signedIn={account.id !== LOCAL_ID && account.signedOut !== true}
          videos={videos}
        />
        {voice}
        <SettingsRow
          icon="model_training"
          label={t('account:profile.train')}
          control={
            <Toggle
              label={t('account:profile.train')}
              value={sharing}
              onChange={(on) => send({ type: 'share', kind: 'traces', on })}
              disabled={busy}
            />
          }
        />
        {adsAsked && (
          <SettingsRow
            icon="campaign"
            label={adsChoice().label}
            control={
              <Toggle
                label={adsChoice().label}
                value={ads}
                onChange={(on) => send({ type: 'share', kind: 'ads', on })}
                disabled={busy}
              />
            }
          />
        )}
      </SettingsGroup>
      <SettingsGroup label={t('account:profile.groups.app')}>
        <LanguageRow chosen={language} />
        <SettingsRow
          icon="contrast"
          label={t('account:profile.theme')}
          value={t(`account:profile.themes.${theme}`)}
          trail="open"
          onPress={() => setPicking(true)}
        />
      </SettingsGroup>
      <SettingsGroup label={t('account:profile.groups.help')}>
        <ProfileFeedback />
        <SettingsRow
          icon="policy"
          label={t('account:profile.privacy')}
          trail="away"
          onPress={openPrivacyPolicy}
        />
      </SettingsGroup>
      <SettingsGroup label={t('account:profile.groups.account')}>
        {anonymous && account.id !== LOCAL_ID && (
          <SettingsRow
            icon="key"
            label={t('account:profile.deletionCode')}
            trail="open"
            onPress={() => setShowingCode(true)}
          />
        )}
        {signedIn && (
          <SettingsRow
            icon="logout"
            label={t('account:profile.signOut')}
            disabled={busy}
            onPress={() => send({ type: 'askSignOut' })}
          />
        )}
        <SettingsRow
          icon="delete"
          label={
            anonymous
              ? t('account:profile.deleteData')
              : removing
                ? t('account:profile.remove')
                : t('account:profile.deleteAccount')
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
          setTheme(choice);
          onTheme(choice);
        }}
      />
      <Sheet open={showingCode} onDismiss={() => setShowingCode(false)}>
        <View className="items-start gap-3">
          <Text
            accessibilityRole="header"
            className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
          >
            {t('account:profile.deletionCode')}
          </Text>
          <Text selectable className="font-label text-sm text-chalk">
            {account.id}
          </Text>
          <Text className="font-sans text-sm text-muted">
            {t('account:profile.deletionNote', { page: DELETE_PAGE })}
          </Text>
          <TextButton
            label={t('account:profile.shareCode')}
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
                title: t('account:profile.trainTitle'),
                text: sharingFacts()
                  .map(({ title, text }) => t('account:profile.fact', { title, text }))
                  .join('\n\n'),
                action: t('account:profile.countMeIn'),
              }
            : {
                title: t('account:profile.adsTitle', { label: adsChoice().label }),
                text: t('account:profile.adsText', { note: adsChoice().note }),
                action: t('account:profile.turnOn'),
              })}
          warn={false}
          onConfirm={() => send({ type: 'agree' })}
          onCancel={() => send({ type: 'cancel' })}
        />
      )}
      {state.matches('signingOut') && (
        <ConfirmDialog
          title={t('account:profile.signOutTitle')}
          text={[t('account:profile.signOutText'), error && failureText(error)]
            .filter(Boolean)
            .join('\n\n')}
          action={
            state.can({ type: 'signOut' })
              ? t('account:profile.signOut')
              : t('account:profile.signingOut')
          }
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
              ? t('account:profile.deleteDataTitle')
              : state.context.removing
                ? t('account:profile.removeTitle')
                : t('account:profile.deleteAccountTitle')
          }
          text={[
            account.id === LOCAL_ID
              ? t('account:profile.goneLocal')
              : state.context.removing
                ? t('account:profile.goneRemove')
                : t('account:profile.goneAll'),
            !state.context.removing && pro && t('account:profile.cancelPro', { store: store() }),
            state.context.removing && unsentNo && t('account:profile.unsentNo'),
            error && failureText(error),
          ]
            .filter(Boolean)
            .join('\n\n')}
          action={
            !state.can({ type: 'delete' })
              ? t('account:profile.deleting')
              : state.context.removing
                ? t('account:profile.removeAction')
                : t('account:profile.deleteAction')
          }
          cancel={t('account:profile.keep')}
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
    <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2 px-4">
      <Icon name="error" size={18} color={colors.warn} />
      <Text className="flex-1 font-sans text-sm text-chalk">{text}</Text>
    </View>
  );
}
