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
import { ProCard, store } from './pro-card';
import { LanguageRow } from './language-row';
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
import { useColors } from '@/components/colors';
import type { Language } from '@/i18n/resources';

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
  onLanguage,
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
  onLanguage: (choice: Language | null) => void;
  voice: ReactNode;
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
    <Screen label={t('account:profile.label')} title={t('account:profile.title')}>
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
                {account.signedOut ? t('account:profile.signedOut') : t('account:profile.signedIn')}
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
          label={t('account:profile.train')}
          note={sharing ? t('account:profile.trainOn') : t('account:profile.trainOff')}
          value={sharing}
          onChange={(on) => send({ type: 'share', kind: 'traces', on })}
          disabled={!state.matches('idle')}
        />
        {adsAsked && (
          <SwitchRow
            {...adsChoice()}
            value={ads}
            onChange={(on) => send({ type: 'share', kind: 'ads', on })}
            disabled={!state.matches('idle')}
          />
        )}
        {state.matches('idle') && error && <Problem text={failureText(error)} />}
      </View>
      {anonymous && account.id !== LOCAL_ID && (
        <View className="items-start gap-2 border-t border-line pt-4">
          <Text className="font-sans text-base text-chalk">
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
          />
        </View>
      )}
      <View className="gap-3 border-t border-line pt-4">
        <View className="gap-1">
          <Text className="font-sans text-base text-chalk">{t('account:profile.theme')}</Text>
          <Text className="font-sans text-sm text-muted">
            {theme === 'system'
              ? t('account:profile.themeSystem')
              : t('account:profile.themeFixed')}
          </Text>
        </View>
        <Segments
          choices={THEME_CHOICES}
          value={theme}
          label={(choice) => t(`account:profile.themes.${choice}`)}
          onChange={(choice) => {
            setTheme(choice);
            onTheme(choice);
          }}
        />
      </View>
      <LanguageRow chosen={language} onChoose={onLanguage} />
      {voice}
      <View className="items-start border-t border-line pt-2">
        <ProfileFeedback />
        <TextButton
          label={t('account:profile.privacy')}
          icon="policy"
          onPress={openPrivacyPolicy}
        />
        {!anonymous && !account.signedOut && (
          <TextButton
            label={t('account:profile.signOut')}
            icon="logout"
            disabled={!state.matches('idle')}
            onPress={() => send({ type: 'askSignOut' })}
          />
        )}
        <TextButton
          label={
            anonymous
              ? t('account:profile.deleteData')
              : removing
                ? t('account:profile.remove')
                : t('account:profile.deleteAccount')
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
    <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
      <Icon name="error" size={18} color={colors.warn} />
      <Text className="flex-1 font-sans text-sm text-chalk">{text}</Text>
    </View>
  );
}
