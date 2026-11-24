import { Text, View } from 'react-native';

import { byMonth, entryOf, historyRow, signed, stepNames } from '@/arenas/arena-view';
import type { History } from '@/arenas/contract';
import { ExerciseFigure } from '@/components/illustrations';
import { Screen } from '@/components/screen';
import type { Day } from '@/lib/day';

import { ArenaRow } from './arena-row';

export function ArenaHistory({ history, today }: { history: History; today: Day }) {
  const { totals } = history;
  return (
    <Screen title="Finished arenas">
      <View className="flex-row justify-between">
        {[
          { value: String(totals.count), label: 'ARENAS' },
          { value: String(totals.lasted), label: 'LASTED' },
          { value: signed(totals.karma), label: 'KARMA' },
        ].map((total) => (
          <View
            key={total.label}
            accessible
            accessibilityLabel={`${total.value} ${total.label.toLowerCase()}`}
            className="gap-2"
          >
            <Text
              maxFontSizeMultiplier={1}
              className="font-sans text-6xl font-extralight leading-numeral tracking-tighter text-chalk"
            >
              {total.value}
            </Text>
            <Text className="font-label text-xs tracking-widest text-muted">{total.label}</Text>
          </View>
        ))}
      </View>
      {history.rows.length === 0 && (
        <Text className="font-sans text-base text-muted">
          Arenas you were in show here once they end.
        </Text>
      )}
      {byMonth(history.rows, today).map((month) => (
        <View key={month.title}>
          <Text
            accessibilityRole="header"
            className="pb-2 font-label text-xs tracking-widest text-muted"
          >
            {month.title}
          </Text>
          {month.rows.map((result) => {
            const entry = entryOf(result);
            const row = historyRow(result, stepNames(entry));
            const first = entry?.steps[0]?.exercise;
            return (
              <ArenaRow
                key={result.id}
                figure={first && <ExerciseFigure exercise={first} size={28} />}
                icon="flag"
                name={result.name}
                sub={row.what}
                how={row.how}
                won={row.won}
                num={row.num}
                unit="KARMA"
                dim={row.lost}
                label={row.label}
              />
            );
          })}
        </View>
      ))}
    </Screen>
  );
}
