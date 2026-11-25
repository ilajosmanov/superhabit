import { Text, View } from 'react-native';
import { t } from 'i18next';

import { Sheet } from '@/components/sheet';
import { isExerciseId } from '@/exercises/registry';
import { exerciseName } from '@/workout/exercise-words';
import type { Board } from '@/leaderboard/leaderboard';
import { capitalise } from '@/lib/text';
import { useColors } from '@/components/colors';

export function PointsSheet({
  open,
  board,
  bonus,
  onDismiss,
}: {
  open: boolean;
  board: Board;
  bonus: number;
  onDismiss: () => void;
}) {
  const colors = useColors();
  const rows = board.rates
    .flatMap((rate) =>
      isExerciseId(rate.exercise) && (rate.per === 'rep' || rate.per === '10 s')
        ? [{ ...rate, id: rate.exercise }]
        : [],
    )
    .sort((a, b) => (a.per === b.per ? b.points - a.points : a.per === 'rep' ? -1 : 1));
  const most = Math.max(...rows.map((row) => row.points), 1);
  const perDay = Math.round(board.bonus.perDay * 100);
  const maxBonus = Math.round(board.bonus.perDay * (board.bonus.days - 1) * 100);
  return (
    <Sheet open={open} onDismiss={onDismiss}>
      <View className="gap-2">
        <Text accessibilityRole="header" className="font-sans text-2xl font-light text-chalk">
          {t('league:points.title')}
        </Text>
        <Text className="font-sans text-sm leading-normal text-soft">
          {t('league:points.text')}
        </Text>
      </View>

      <View>
        <View className="h-7 flex-row items-center justify-between">
          <Text className="font-label text-xs tracking-widest text-muted">
            {t('league:points.exercise')}
          </Text>
          <Text className="font-label text-xs tracking-widest text-muted">
            {t('league:points.perRep')}
          </Text>
        </View>
        <View className="border-t border-line">
          {rows.map(({ id, per, points }) => (
            <View
              key={id}
              accessible
              accessibilityLabel={t(
                per === 'rep' ? 'league:points.repLabel' : 'league:points.secondsLabel',
                { name: exerciseName(id), points },
              )}
              className="h-11 flex-row items-center gap-4 border-b border-line"
            >
              <View className="flex-1 gap-1.5">
                <Text className="font-sans text-sm text-chalk">{capitalise(exerciseName(id))}</Text>
                <View
                  className="h-0.5 rounded-full"
                  style={{
                    width: `${Math.round((points / most) * 100)}%`,
                    backgroundColor: id === 'squat' ? colors.soft : colors.edge,
                  }}
                />
              </View>
              <View className="flex-row items-baseline gap-1.5">
                <Text className="font-sans text-lg font-light text-chalk">{points.toFixed(1)}</Text>
                <Text className="w-10 font-label text-xs tracking-widest text-muted">
                  {per === 'rep' ? '' : t('league:points.per10')}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View accessible className="flex-row items-center justify-between gap-4">
        <View className="flex-1 gap-1">
          <Text className="font-sans text-sm text-chalk">{t('league:points.bonus')}</Text>
          <Text className="font-sans text-xs text-muted">
            {t('league:points.bonusText', { perDay, max: maxBonus })}
          </Text>
        </View>
        <Text className="font-sans text-lg font-light text-chalk">+{bonus}%</Text>
      </View>
    </Sheet>
  );
}
