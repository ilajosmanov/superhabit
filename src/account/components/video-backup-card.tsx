import { useMachine } from '@xstate/react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { failureText } from '@/account/call';
import { keepVideoBackup, type CloudVideos } from '@/account/store';
import { backups } from '@/account/video-backup';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { useColors } from '@/components/colors';
import { SwitchRow } from '@/components/switch-row';
import { TextButton } from '@/components/text-button';
import { dateLocale } from '@/lib/day';

const dateWords = (at: number) =>
  new Date(at).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' });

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
          <Text className="font-sans text-base text-chalk">{t('account:backup.title')}</Text>
          <Text className="font-sans text-sm text-muted">{t('account:backup.signIn')}</Text>
        </View>
      ) : paid ? (
        <>
          <SwitchRow
            label={t('account:backup.title')}
            note={backup.on ? t('account:backup.on') : t('account:backup.off')}
            value={backup.on}
            onChange={(on) => keepVideoBackup({ ...backup, on })}
          />
          {backup.on && (
            <SwitchRow
              label={t('account:backup.mobileData')}
              note={
                backup.mobileData ? t('account:backup.anyConnection') : t('account:backup.wifiOnly')
              }
              value={backup.mobileData}
              onChange={(mobileData) => keepVideoBackup({ ...backup, mobileData })}
            />
          )}
        </>
      ) : (
        <View className="gap-1">
          <Text className="font-sans text-base text-chalk">{t('account:backup.backedUp')}</Text>
          <Text className="font-sans text-sm text-muted">
            {deleteOn === null
              ? t('account:backup.ended')
              : t('account:backup.endedOn', { date: dateWords(deleteOn) })}
          </Text>
        </View>
      )}
      {count > 0 && (
        <View className="items-start gap-1">
          <Text className="font-sans text-sm text-muted">
            {t('account:backup.count', { count })}
          </Text>
          {signedIn && (
            <TextButton
              label={t('account:backup.delete')}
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
    </View>
  );
}
