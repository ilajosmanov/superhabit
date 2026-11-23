import { Text, View } from 'react-native';
import { t } from 'i18next';

import {
  ABOVE,
  BELOW,
  endsIn,
  LEAGUES,
  leagueName,
  scored,
  standing,
  weekDay,
  weekLetters,
  closesAt,
  type Board,
  type League,
} from '@/leaderboard/leaderboard';
import { useColors } from '@/components/colors';

function Steps({ league }: { league: League }) {
  const colors = useColors();
  const at = LEAGUES.indexOf(league);
  return (
    <View
      accessible
      accessibilityLabel={t('league:place.steps', { league: leagueName(league), at: at + 1 })}
      className="h-5 flex-row items-end gap-0.5"
    >
      {LEAGUES.map((step, i) => (
        <View
          key={step}
          className="w-1.5 rounded-sm"
          style={{ height: 8 + i * 6, backgroundColor: i === at ? colors.chalk : colors.line }}
        />
      ))}
    </View>
  );
}

function Week({ endsAt, readAt }: { endsAt: number; readAt: number }) {
  const colors = useColors();
  const today = weekDay(endsAt, readAt);
  const left = endsIn(endsAt, readAt);
  return (
    <View className="gap-2 pb-4">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-4">
        <Text className="font-label text-xs tracking-widest text-muted">
          {t('league:place.thisWeek')}
        </Text>
        <Text
          className="font-label text-xs tracking-widest"
          style={{ color: today === 6 ? colors.chalk : colors.muted }}
        >
          {left}
        </Text>
      </View>
      <View
        accessible
        accessibilityLabel={t('league:place.day', {
          day: today + 1,
          left: left.toLocaleLowerCase(),
        })}
        className="flex-row gap-1"
      >
        {weekLetters(endsAt).map((letter, i) => (
          <View key={i} className="flex-1 items-center gap-1.5">
            <View
              className="h-1.5 self-stretch rounded-full"
              style={
                i < today
                  ? { backgroundColor: colors.edge }
                  : {
                      borderWidth: i === today ? 1.5 : 1,
                      borderColor: i === today ? colors.chalk : colors.line,
                    }
              }
            />
            <Text
              className="font-label text-xs"
              style={{ color: i === today ? colors.chalk : colors.faint }}
            >
              {letter}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Rules({ league, endsAt }: { league: League; endsAt: number }) {
  const above = ABOVE[league];
  const below = BELOW[league];
  const rules = [
    [t('league:place.oneWeek'), t('league:place.oneWeekText', { when: closesAt(endsAt) })],
    [t('league:place.board'), t('league:place.boardText', { league: leagueName(league) })],
    [
      t('league:place.moving'),
      [
        above
          ? t('league:place.moveUp', { league: leagueName(above) })
          : t('league:place.topLeague'),
        below ? t('league:place.drop', { league: leagueName(below) }) : t('league:place.noDrop'),
      ].join(' '),
    ],
  ];
  return (
    <View className="border-t border-line">
      {rules.map(([term, meaning]) => (
        <View
          key={term}
          accessible
          className="min-h-13 flex-row items-center gap-4 border-b border-line py-2"
        >
          <Text className="w-24 font-label text-xs tracking-widest text-muted">{term}</Text>
          <Text className="flex-1 font-sans text-sm leading-snug text-soft">{meaning}</Text>
        </View>
      ))}
    </View>
  );
}

export function YourPlace({
  board,
  readAt,
  bonus,
  streak,
}: {
  board: Board;
  readAt: number;
  bonus: number;
  streak: number;
}) {
  const colors = useColors();
  const you = board.rows.find((row) => row.you);
  const counted = you !== undefined && you.points > 0;
  const n = board.rows.length;
  return (
    <>
      <View className="gap-4">
        <View accessible className="flex-row items-end gap-4">
          <Text
            maxFontSizeMultiplier={1}
            className="font-sans text-9xl font-thin leading-numeral tracking-tighter"
            style={{ color: counted ? colors.chalk : colors.faint }}
          >
            {counted ? you.rank : 0}
          </Text>
          <View className="flex-1 gap-1.5 pb-3">
            <Steps league={board.league} />
            <Text className="font-label text-xs tracking-widest text-chalk">
              {t('league:place.league', { league: t(`league:caps.${board.league}`) })}
            </Text>
            <Text className="font-label text-xs tracking-widest text-muted">
              {counted
                ? t('league:place.of', { total: n, count: you.points })
                : t('league:place.onBoard', { total: n })}
            </Text>
          </View>
        </View>
        <Text accessibilityLiveRegion="polite" className="font-sans text-lg font-light text-chalk">
          {standing(board)}
        </Text>
      </View>

      {!scored(board) && !board.last && <Rules league={board.league} endsAt={board.endsAt} />}

      <View>
        <Week endsAt={board.endsAt} readAt={readAt} />
        {bonus > 0 && (
          <View
            accessible
            accessibilityLabel={t('league:place.bonusLabel', { bonus, count: streak })}
            className="h-14 flex-row items-center justify-between border-y border-line"
          >
            <Text className="font-label text-xs tracking-widest text-muted">
              {t('league:place.bonus')}
            </Text>
            <View className="flex-row items-baseline gap-2.5">
              <Text className="font-label text-xs tracking-widest text-muted">
                {t('league:place.days', { count: streak })}
              </Text>
              <Text className="font-sans text-xl font-light text-chalk">+{bonus}%</Text>
            </View>
          </View>
        )}
      </View>
    </>
  );
}
