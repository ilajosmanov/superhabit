import { useMachine } from '@xstate/react';
import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { failureText } from '@/account/call';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { SwitchRow } from '@/components/switch-row';
import { TextButton } from '@/components/text-button';
import { Waiting } from '@/components/waiting';
import { PointsSheet } from '@/leaderboard/components/points-sheet';
import { Standings } from '@/leaderboard/components/standings';
import { WeekResult } from '@/leaderboard/components/week-result';
import { YourPlace } from '@/leaderboard/components/your-place';
import {
  asksVisibility,
  bonusOf,
  leaderboard,
  unseenClose,
  type Problem,
  type TabEvents,
} from '@/leaderboard/leaderboard';
import { useColors } from '@/components/colors';

const problemText = (problem: Problem) =>
  problem === 'closing' ? t('league:screen.closing') : failureText(problem);

export function LeagueScreen({
  tab,
  streak,
  onScore,
  children,
}: {
  tab: TabEvents;
  streak: number;
  onScore: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  const [state, send] = useMachine(leaderboard, { input: { tab } });
  const { board, problem, readAt, saveFailed, pending, seen, pulled } = state.context;
  const [explained, setExplained] = useState(false);
  const reading = state.matches('loading') || state.matches('failing');

  if (!board) {
    if (reading || !problem)
      return <Waiting exercise="jumping-jack" text={t('league:screen.finding')} />;
    return (
      <Screen label={t('screens.leagueLabel')} title={t('screens.league')}>
        <View className="items-start gap-2">
          <Text className="font-sans text-base text-soft">{problemText(problem)}</Text>
          <TextButton
            label={t('league:screen.tryAgain')}
            icon="refresh"
            onPress={() => send({ type: 'retry' })}
          />
        </View>
      </Screen>
    );
  }

  const last = unseenClose(board, seen);
  if (last) {
    return <WeekResult last={last} league={board.league} onSeen={() => send({ type: 'seen' })} />;
  }

  const you = board.rows.find((row) => row.you);
  const visible = pending ?? board.visible;
  const bonus = bonusOf(board.bonus, streak);
  return (
    <Screen
      label={t('screens.leagueLabel')}
      action={
        <IconButton
          icon="help"
          label={t('league:screen.how')}
          size={20}
          edge
          onPress={() => setExplained(true)}
        />
      }
      refresh={{ refreshing: pulled, onRefresh: () => send({ type: 'retry' }) }}
      footer={
        you?.points === 0 &&
        board.endsAt > readAt && (
          <PrimaryButton label={t('league:screen.first')} onPress={onScore} />
        )
      }
    >
      {problem && (
        <View accessibilityLiveRegion="polite" className="items-start gap-1">
          <View className="flex-row items-center gap-2">
            <Icon name="cloud_off" size={18} color={colors.warn} />
            <Text className="flex-1 font-sans text-sm text-chalk">
              {t('league:screen.outOfDate', { problem: problemText(problem) })}
            </Text>
          </View>
        </View>
      )}
      <YourPlace board={board} readAt={readAt} bonus={bonus} streak={streak} />
      <Standings board={board} hidden={visible !== true} />
      <View className="-mt-4 gap-3">
        <SwitchRow
          label={t('league:screen.showName')}
          note={visible ? t('league:screen.shown') : t('league:screen.hidden')}
          value={visible === true}
          onChange={(visible) => send({ type: 'show', visible })}
          disabled={!state.matches('shown')}
        />
        {saveFailed && (
          <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-chalk">
            {saveFailed === 'failed' ? t('league:screen.saveFailed') : failureText(saveFailed)}
          </Text>
        )}
      </View>
      {asksVisibility(state) && (
        <ConfirmDialog
          title={t('league:screen.askTitle')}
          text={t('league:screen.askText')}
          action={t('league:screen.showMe')}
          cancel={t('league:screen.stayHidden')}
          warn={false}
          onConfirm={() => send({ type: 'show', visible: true })}
          onCancel={() => send({ type: 'show', visible: false })}
          onDismiss={() => send({ type: 'later' })}
        />
      )}
      <PointsSheet
        open={explained}
        board={board}
        bonus={bonus}
        onDismiss={() => setExplained(false)}
      />
      {children}
    </Screen>
  );
}
