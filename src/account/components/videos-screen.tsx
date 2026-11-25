import { useMachine } from '@xstate/react';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { failureText } from '@/account/call';
import { keepVideoBackup, type CloudVideos } from '@/account/store';
import { backups } from '@/account/video-backup';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Screen } from '@/components/screen';
import { SettingsGroup, SettingsRow } from '@/components/settings';
import { Tag } from '@/components/tag';
import { Toggle } from '@/components/toggle';
import { TonalButton } from '@/components/tonal-button';
import { dateLocale } from '@/lib/day';

const dateWords = (at: number) =>
  new Date(at).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' });

export function VideosRow({
  paid,
  signedIn,
  videos,
}: {
  paid: boolean;
  signedIn: boolean;
  videos: CloudVideos;
}) {
  const router = useRouter();
  return (
    <SettingsRow
      icon="videocam"
      label={t('account:backup.page')}
      value={
        paid && signedIn && videos.backup.on
          ? t('account:backup.valueOn')
          : t('account:backup.valueOff')
      }
      trail="open"
      onPress={() => router.push('/profile/videos')}
    />
  );
}

function footerOf(paid: boolean, signedIn: boolean, { backup, deleteOn, takes }: CloudVideos) {
  if (paid && !signedIn) return t('account:backup.signIn');
  if (paid && backup.on)
    return `${t('account:backup.on')} ${backup.mobileData ? t('account:backup.anyConnection') : t('account:backup.wifiOnly')}`;
  if (paid) return t('account:backup.off');
  if (takes.length === 0) return t('account:backup.free');
  return deleteOn === null
    ? t('account:backup.ended')
    : t('account:backup.endedOn', { date: dateWords(deleteOn) });
}

export function VideosScreen({
  paid,
  signedIn,
  videos,
}: {
  paid: boolean;
  signedIn: boolean;
  videos: CloudVideos;
}) {
  const router = useRouter();
  const [state, send] = useMachine(backups);
  const { backup, takes } = videos;
  const count = takes.length;
  const canBackUp = paid && signedIn;
  return (
    <Screen title={t('account:backup.page')}>
      {count > 0 && (
        <View className="flex-row items-end gap-3">
          <Text className="font-sans text-8xl font-thin leading-none tracking-tighter text-chalk">
            {count}
          </Text>
          <Text className="pb-2 font-label text-xs tracking-widest text-muted">
            {t('account:backup.inCloud')}
          </Text>
        </View>
      )}
      <SettingsGroup footer={footerOf(paid, signedIn, videos)}>
        <SettingsRow
          icon="cloud_upload"
          label={t('account:backup.title')}
          disabled={!canBackUp}
          control={
            <View className="flex-row items-center gap-3">
              {!paid && <Tag label={t('account:proCard.pro')} />}
              <Toggle
                label={t('account:backup.title')}
                value={canBackUp && backup.on}
                disabled={!canBackUp}
                onChange={(on) => keepVideoBackup({ ...backup, on })}
              />
            </View>
          }
        />
        {canBackUp && backup.on && (
          <SettingsRow
            icon="signal_cellular_alt"
            label={t('account:backup.mobileData')}
            control={
              <Toggle
                label={t('account:backup.mobileData')}
                value={backup.mobileData}
                onChange={(mobileData) => keepVideoBackup({ ...backup, mobileData })}
              />
            }
          />
        )}
      </SettingsGroup>
      {count > 0 && signedIn && (
        <SettingsGroup>
          <SettingsRow
            icon="cloud_off"
            label={t('account:backup.delete')}
            warn
            disabled={!state.matches('idle')}
            onPress={() => send({ type: 'ask' })}
          />
        </SettingsGroup>
      )}
      {!paid && (
        <View className="items-start">
          <TonalButton
            label={t('account:proCard.see')}
            icon="all_inclusive"
            onPress={() => router.push({ pathname: '/pro', params: { from: 'profile' } })}
          />
        </View>
      )}
      {(state.matches('asking') || state.matches('deleting') || state.matches('failed')) && (
        <ConfirmDialog
          title={t('account:backup.deleteTitle')}
          text={[
            t('account:backup.deleteText'),
            state.context.error && failureText(state.context.error),
          ]
            .filter(Boolean)
            .join('\n\n')}
          action={
            state.matches('asking')
              ? t('account:backup.deleteAction')
              : t('account:backup.deleting')
          }
          cancel={t('account:backup.keep')}
          disabled={!state.matches('asking')}
          onConfirm={() => send({ type: 'delete' })}
          onCancel={() => send({ type: 'cancel' })}
        />
      )}
    </Screen>
  );
}
