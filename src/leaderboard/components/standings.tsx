import * as Sentry from '@sentry/react-native';
import { StyleSheet, Text, View } from 'react-native';
import { t } from 'i18next';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import {
  ABOVE,
  BELOW,
  LEAGUES,
  leagueName,
  shownRows,
  type Board,
  type League,
  type Row,
} from '@/leaderboard/leaderboard';
import { useColors } from '@/components/colors';

function spokenMove({ league, move }: Row) {
  const to = move === 'up' ? ABOVE[league] : move === 'down' ? BELOW[league] : null;
  return to
    ? t(move === 'up' ? 'league:standings.movingUp' : 'league:standings.dropping', {
        league: leagueName(to),
      })
    : '';
}

function Medal({ league, you }: { league: Row['league']; you: boolean }) {
  const colors = useColors();
  return (
    <View style={styles.medal}>
      <View style={[styles.cut, { backgroundColor: you ? colors.surface : colors.ground }]} />
      <Icon name="workspace_premium" size={19} color={colors[league]} filled />
    </View>
  );
}

function Place({ row, top, hidden }: { row: Row; top: number; hidden: boolean }) {
  const colors = useColors();
  const { rank, you, name, image, points } = row;
  const place = points > 0 ? String(rank) : '–';
  return (
    <View
      accessible
      accessibilityLabel={t(points > 0 ? 'league:standings.ranked' : 'league:standings.unranked', {
        rank,
        league: leagueName(row.league),
        who: you
          ? hidden
            ? t('league:standings.youHidden')
            : t('league:standings.you')
          : (name ?? t('league:standings.hiddenAthlete')),
        count: points,
        move: spokenMove(row),
      })}
      className={`h-13 flex-row items-center gap-3.5 ${you ? '-mx-3 rounded-xl bg-surface px-3' : ''}`}
    >
      <Text className={`w-7 font-sans text-xl font-extralight ${you ? 'text-mark' : 'text-soft'}`}>
        {place}
      </Text>
      <View>
        {name ? (
          <Avatar name={name} image={image} size="small" lit={you} />
        ) : (
          <View className="size-8 items-center justify-center rounded-full border border-line">
            <Icon name="visibility_off" size={16} color={colors.faint} />
          </View>
        )}
        <Medal league={row.league} you={you} />
      </View>
      <View className="flex-1 gap-1.5">
        <View className="flex-row items-center gap-1.5">
          <Sentry.Mask style={{ flexShrink: 1 }}>
            <Text
              numberOfLines={1}
              className={`font-sans text-base ${name ? 'text-chalk' : 'text-muted'}`}
            >
              {name ?? t('league:standings.hiddenAthlete')}
            </Text>
          </Sentry.Mask>
          {you && hidden && <Icon name="visibility_off" size={14} color={colors.faint} />}
          {row.move !== 'stay' && (
            <Icon
              name={row.move === 'up' ? 'arrow_upward' : 'arrow_downward'}
              size={15}
              color={you ? colors.chalk : colors.muted}
            />
          )}
        </View>
        {points > 0 && (
          <View
            className="h-0.5 rounded-full"
            style={{
              width: `${Math.max(2, Math.round((points / top) * 100))}%`,
              backgroundColor: you ? colors.accent : colors.edge,
            }}
          />
        )}
      </View>
      <Text className={`font-label text-sm ${you ? 'text-chalk' : 'text-soft'}`}>{points}</Text>
    </View>
  );
}

function More({ count, league }: { count: number; league: League }) {
  return (
    <View
      accessible
      accessibilityLabel={t('league:standings.more', { count, league: leagueName(league) })}
      style={styles.more}
    >
      <Text className="w-7 font-sans text-xl text-faint">⋮</Text>
      <Text className="font-label text-xs tracking-widest text-muted">
        {t('league:standings.moreCaps', { count })}
      </Text>
    </View>
  );
}

export function Standings({ board, hidden }: { board: Board; hidden: boolean }) {
  const colors = useColors();
  const groups = [...LEAGUES]
    .reverse()
    .flatMap((league) =>
      league === board.league
        ? [{ league, size: board.rows.length, rows: board.rows }]
        : board.others.filter((other) => other.league === league),
    );
  const top = Math.max(0, ...groups.flatMap(({ rows }) => rows.map((row) => row.points)));
  return (
    <View className="mb-4">
      {groups.map(({ league, size, rows }, i) => (
        <View key={league}>
          <View
            accessible
            accessibilityLabel={t('league:standings.size', {
              league: leagueName(league),
              count: size,
            })}
            style={[styles.line, i > 0 && styles.between, { backgroundColor: colors.line }]}
          />
          {shownRows(rows).map((item, at) =>
            typeof item === 'number' ? (
              <More key={`more-${at}`} count={item} league={league} />
            ) : (
              <Place key={item.rank} row={item} top={top} hidden={hidden} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { height: 1, marginBottom: 4 },
  between: { marginTop: 16, marginBottom: 16 },
  more: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 14 },
  medal: {
    position: 'absolute',
    left: -6,
    bottom: -7,
    width: 20,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cut: { position: 'absolute', left: 3, top: 3, width: 14, height: 15, borderRadius: 9999 },
});
