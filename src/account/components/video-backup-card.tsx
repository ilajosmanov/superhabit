import { useMachine } from '@xstate/react';
import { Text, View } from 'react-native';

import { FAILURE_TEXT } from '@/account/call';
import { keepVideoBackup, type CloudVideos } from '@/account/store';
import { backups } from '@/account/video-backup';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { useColors } from '@/components/colors';
import { SwitchRow } from '@/components/switch-row';
import { TextButton } from '@/components/text-button';

const dateWords = (at: number) =>
  new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });

export function VideoBackupCard({
  paid,
  signedIn,
  videos,
}: {
  paid: boolean;
  signedIn: boolean;
  videos: CloudVideos;
}) {
  const colors = useColors();
  const [state, send] = useMachine(backups);
  const { backup, deleteOn, takes } = videos;
  const count = takes.length;
  if (!paid && count === 0) return null;
  return (
    <View className="gap-3 border-t border-line pt-4">
      {paid && !signedIn ? (
        <View className="gap-1">
          <Text className="font-sans text-base text-chalk">Back up videos</Text>
          <Text className="font-sans text-sm text-muted">
            Sign in with Google to back up videos.
          </Text>
        </View>
      ) : paid ? (
        <>
          <SwitchRow
            label="Back up videos"
            note={
              backup.on
                ? 'On every phone you use, each video goes to your cloud. Once it is there, it can leave the phone to free space and plays from the cloud.'
                : 'Videos stay only on the phone that filmed them, for 30 days.'
            }
            value={backup.on}
            onChange={(on) => keepVideoBackup({ ...backup, on })}
          />
          {backup.on && (
            <SwitchRow
              label="Use mobile data"
              note={backup.mobileData ? 'Backs up on any connection.' : 'Backs up on Wi-Fi only.'}
              value={backup.mobileData}
              onChange={(mobileData) => keepVideoBackup({ ...backup, mobileData })}
            />
          )}
        </>
      ) : (
        <View className="gap-1">
          <Text className="font-sans text-base text-chalk">Backed-up videos</Text>
          <Text className="font-sans text-sm text-muted">
            {deleteOn === null
              ? 'Pro has ended, so your backed-up videos are deleted 30 days after it ended.'
              : `Pro has ended, so your backed-up videos are deleted on ${dateWords(deleteOn)}.`}{' '}
            Get Pro again to keep them.
          </Text>
        </View>
      )}
      {count > 0 && (
        <View className="items-start gap-1">
          <Text className="font-sans text-sm text-muted">
            {count === 1 ? '1 video' : `${count} videos`} in your cloud.
          </Text>
          {signedIn && (
            <TextButton
              label="Delete backed-up videos"
              icon="cloud_off"
              color={colors.warn}
              disabled={!state.matches('idle')}
              onPress={() => send({ type: 'ask' })}
            />
          )}
        </View>
      )}
      {(state.matches('asking') || state.matches('deleting') || state.matches('failed')) && (
        <ConfirmDialog
          title="Delete backed-up videos?"
          text={[
            "Every video in your cloud goes, and backup turns off. Videos that aren't on this phone anymore are gone for good.",
            state.context.error && FAILURE_TEXT[state.context.error],
          ]
            .filter(Boolean)
            .join('\n\n')}
          action={state.matches('asking') ? 'Delete' : 'Deleting…'}
          cancel="Keep them"
          disabled={!state.matches('asking')}
          onConfirm={() => send({ type: 'delete' })}
          onCancel={() => send({ type: 'cancel' })}
        />
      )}
    </View>
  );
}
