import { useMachine } from '@xstate/react';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { FAILURE_TEXT } from '@/account/call';
import { keepVideoBackup, type CloudVideos } from '@/account/store';
import { backups } from '@/account/video-backup';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Screen } from '@/components/screen';
import { SettingsGroup, SettingsRow } from '@/components/settings';
import { Tag } from '@/components/tag';
import { Toggle } from '@/components/toggle';
import { TonalButton } from '@/components/tonal-button';

const dateWords = (at: number) =>
  new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });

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
      label={'Videos'}
      value={paid && signedIn && videos.backup.on ? 'Backed up' : 'On this phone'}
      trail="open"
      onPress={() => router.push('/profile/videos')}
    />
  );
}

function footerOf(paid: boolean, signedIn: boolean, { backup, deleteOn, takes }: CloudVideos) {
  if (paid && !signedIn) return 'Sign in with Google to back up videos.';
  if (paid && backup.on)
    return `${'On every phone you use, each video goes to your cloud. Once it is there, it can leave the phone to free space and plays from the cloud.'} ${backup.mobileData ? 'Backs up on any connection.' : 'Backs up on Wi-Fi only.'}`;
  if (paid) return 'Videos stay only on the phone that filmed them, for 30 days.';
  if (takes.length === 0)
    return 'Videos stay only on the phone that filmed them, for 30 days. With Pro they go to your cloud and stay.';
  return deleteOn === null
    ? 'Pro has ended, so your backed-up videos are deleted 30 days after it ended. Get Pro again to keep them.'
    : `Pro has ended, so your backed-up videos are deleted on ${dateWords(deleteOn)}. Get Pro again to keep them.`;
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
    <Screen title={'Videos'}>
      {count > 0 && (
        <View className="flex-row items-end gap-3">
          <Text className="font-sans text-8xl font-thin leading-none tracking-tighter text-chalk">
            {count}
          </Text>
          <Text className="pb-2 font-label text-xs tracking-widest text-muted">
            {'IN YOUR CLOUD'}
          </Text>
        </View>
      )}
      <SettingsGroup footer={footerOf(paid, signedIn, videos)}>
        <SettingsRow
          icon="cloud_upload"
          label={'Back up videos'}
          disabled={!canBackUp}
          control={
            <View className="flex-row items-center gap-3">
              {!paid && <Tag label={'PRO'} />}
              <Toggle
                label={'Back up videos'}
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
            label={'Use mobile data'}
            control={
              <Toggle
                label={'Use mobile data'}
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
            label={'Delete backed-up videos'}
            warn
            disabled={!state.matches('idle')}
            onPress={() => send({ type: 'ask' })}
          />
        </SettingsGroup>
      )}
      {!paid && (
        <View className="items-start">
          <TonalButton
            label={'See Pro'}
            icon="all_inclusive"
            onPress={() => router.push({ pathname: '/pro', params: { from: 'profile' } })}
          />
        </View>
      )}
      {(state.matches('asking') || state.matches('deleting') || state.matches('failed')) && (
        <ConfirmDialog
          title={'Delete backed-up videos?'}
          text={[
            "Every video in your cloud goes, and backup turns off. Videos that aren't on this phone anymore are gone for good.",
            state.context.error && FAILURE_TEXT[state.context.error],
          ]
            .filter(Boolean)
            .join('\n\n')}
          action={state.matches('asking') ? 'Delete' : 'Deleting…'}
          cancel={'Keep them'}
          disabled={!state.matches('asking')}
          onConfirm={() => send({ type: 'delete' })}
          onCancel={() => send({ type: 'cancel' })}
        />
      )}
    </Screen>
  );
}
