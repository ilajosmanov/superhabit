import { useMachine } from '@xstate/react';
import { useImperativeHandle, useState, type Ref } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { dimAccent } from './charts';
import { ProTeaser } from './pro-teaser';
import { problemText } from './questions';
import { ShapeChart } from './shape';
import type { History } from '@/coach/history';
import { held, longName, rangeOf, RANGES, reviewRows, type Range } from '@/coach/history-view';
import { allTime, look } from '@/coach/look';
import { historySpokes, MIN_SPOKES } from '@/coach/shape';
import { Chip, ChipRow } from '@/components/chip';
import { useColors } from '@/components/colors';
import { FigureTile } from '@/components/figure-tile';
import { haptic } from '@/components/haptics';
import { Icon } from '@/components/icon';
import { ArmFigure } from '@/components/illustrations';
import { GUTTER } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { useToday } from '@/components/today';
import { Waiting } from '@/components/waiting';
import { EXERCISES } from '@/exercises/registry';
import { capitalise } from '@/lib/text';
import { light } from '@/theme';

const BAR_TALL = 110;
const GHOST_BARS = [48, 66, 84, 80, 54, 76];

const styles = StyleSheet.create({
  bars: { height: 172, flexDirection: 'row', alignItems: 'flex-end' },
  column: { flex: 1, alignItems: 'center', gap: 8 },
  bar: { width: '100%', borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  small: { fontSize: 14, lineHeight: 20 },
  large: { fontSize: 20, lineHeight: 28 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  move: { gap: 14, padding: 16, borderRadius: 20, borderWidth: 1 },
  review: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 76,
    borderBottomWidth: 1,
  },
  ghosts: {
    height: 120,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  ghost: {
    flex: 1,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderStyle: 'dashed',
  },
});

export function AllTimeLocked({ onPro }: { onPro: () => void }) {
  const colors = useColors();
  return (
    <ProTeaser
      title="See how far you have come"
      sentence="Three months, six, a year: days trained each month, your shape then and now, and every best set since your first day."
      onPro={onPro}
    >
      <View style={[styles.ghosts, { borderBottomColor: colors.line }]}>
        {GHOST_BARS.map((height, i) => (
          <View key={i} style={[styles.ghost, { height, borderColor: colors.edge }]} />
        ))}
      </View>
    </ProTeaser>
  );
}

export function AllTime({
  hidden,
  reload,
  onReview,
  onPro,
}: {
  hidden: boolean;
  reload?: Ref<() => void>;
  onReview: (id: string) => void;
  onPro: () => void;
}) {
  const [state, send] = useMachine(look, { input: { load: allTime } });
  useImperativeHandle(reload, () => () => send({ type: 'reload' }), [send]);
  const [range, setRange] = useState<Range>('6 months');
  const { look: shown, problem } = state.context;
  if (hidden) return null;
  if (state.matches('stuck'))
    return (
      <View className="items-start gap-2">
        <Text className="font-sans text-base text-soft">{problemText(problem ?? 'failed', 0)}</Text>
        <TextButton
          label="Try again"
          icon="refresh"
          start
          onPress={() => send({ type: 'retry' })}
        />
      </View>
    );
  if (shown?.kind === 'locked') return <AllTimeLocked onPro={onPro} />;
  if (shown?.kind !== 'history')
    return (
      <View className="h-96">
        <Waiting exercise="situp" text="Reading your months" />
      </View>
    );
  return <Progress history={shown.history} range={range} onRange={setRange} onReview={onReview} />;
}

export function Progress({
  history,
  range,
  onRange,
  onReview,
}: {
  history: History;
  range: Range;
  onRange: (range: Range) => void;
  onReview: (id: string) => void;
}) {
  const colors = useColors();
  const current = useToday().slice(0, 7);
  const shown = rangeOf(history, range, current);
  const then = shown.before;
  const spokes = shown.now && then ? historySpokes(shown.now, then) : [];
  const top = Math.max(1, ...shown.bars.map(({ n }) => n));
  const reviews = reviewRows(history);

  return (
    <View className="gap-12">
      <ChipRow>
        {RANGES.map((one) => (
          <Chip
            key={one}
            label={one}
            selected={one === range}
            onPress={() => {
              if (one === range) return;
              haptic('select');
              onRange(one);
            }}
          />
        ))}
      </ChipRow>

      <View className="gap-7">
        <View
          accessible
          accessibilityLabel={`${shown.trainedDays} days trained ${shown.length.toLowerCase()}, from ${longName(shown.months[0]?.month ?? current)} to ${longName(current)}`}
          className="gap-4"
        >
          <Text className="font-label text-xs tracking-widest text-muted">{shown.span}</Text>
          <View className="-ml-1.5 flex-row items-end gap-4">
            <Text
              maxFontSizeMultiplier={1}
              className="font-sans text-[144px] font-extralight leading-numeral tracking-tighter text-chalk"
            >
              {shown.trainedDays}
            </Text>
            <View className="shrink gap-1.5 pb-3">
              <Text className="font-label text-xs tracking-widest text-chalk">DAYS TRAINED</Text>
              <Text className="font-label text-xs tracking-widest text-muted">{shown.length}</Text>
            </View>
          </View>
        </View>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Days trained each month: ${shown.bars.map(({ month, n }) => `${longName(month)} ${n}`).join(', ')}`}
          style={[styles.bars, { gap: shown.bars.length > 6 ? 4 : 10 }]}
        >
          {shown.bars.map(({ month, name, n, latest }) => (
            <View key={month} style={styles.column}>
              <Text
                maxFontSizeMultiplier={1.2}
                className="font-sans font-light tracking-tight"
                style={[
                  shown.bars.length > 6 ? styles.small : styles.large,
                  { color: latest ? colors.chalk : colors.muted },
                ]}
              >
                {n}
              </Text>
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(2, (n / top) * BAR_TALL),
                    backgroundColor: latest ? colors.accent : dimAccent(colors),
                  },
                ]}
              />
              <Text
                numberOfLines={1}
                className="font-label text-xs tracking-wider"
                style={{ color: latest ? colors.chalk : colors.subtle }}
              >
                {shown.bars.length > 6 ? name.charAt(0) : name}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {then && spokes.length >= MIN_SPOKES && (
        <ShapeChart spokes={spokes} then={`IN ${longName(then.month).toUpperCase()}`} />
      )}

      {shown.moves.length > 0 && <Moves moves={shown.moves} months={shown.months.length} />}

      <View className="gap-4">
        <Text className="font-label text-xs tracking-widest text-muted">IN ALL</Text>
        <View className="flex-row gap-3 border-y border-line py-6">
          {[
            {
              n: shown.totals.reps.toLocaleString('en'),
              label: 'REPS',
              spoken: `${shown.totals.reps} reps in all`,
            },
            {
              n: held(shown.totals.heldSeconds),
              label: 'HELD',
              spoken: `${held(shown.totals.heldSeconds)} held in all`,
            },
            {
              n: String(shown.totals.workouts),
              label: 'WORKOUTS',
              spoken: `${shown.totals.workouts} workouts`,
            },
          ].map(({ n, label, spoken }) => (
            <View key={label} accessible accessibilityLabel={spoken} className="flex-1 gap-2">
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                className="font-sans text-3xl font-extralight leading-none tracking-tighter text-chalk"
              >
                {n}
              </Text>
              <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
            </View>
          ))}
        </View>
      </View>

      {reviews.length > 0 && (
        <View className="gap-1">
          <View className="flex-row items-center gap-2">
            <ArmFigure size={18} color={colors.muted} weight={2} />
            <Text
              accessibilityRole="header"
              className="font-label text-xs tracking-widest text-muted"
            >
              MONTH BY MONTH
            </Text>
          </View>
          {reviews.map(({ id, month, trainedDays, focus }) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={`${capitalise(month.toLowerCase())}: ${trainedDays} days trained. ${focus}`}
              android_ripple={{ color: colors.line }}
              onPress={() => onReview(id)}
              style={[styles.review, { borderBottomColor: colors.line }]}
            >
              <View className="w-14 gap-0.5">
                <Text className="font-sans text-3xl font-extralight leading-none tracking-tighter text-chalk">
                  {trainedDays}
                </Text>
                <Text className="font-label text-xs tracking-widest text-muted">DAYS</Text>
              </View>
              <View className="flex-1 gap-1">
                <Text className="font-label text-xs tracking-widest text-muted">{month}</Text>
                <Text numberOfLines={1} className="font-sans text-[17px] tracking-tight text-chalk">
                  {focus}
                </Text>
              </View>
              <Icon name="chevron_right" size={20} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

type Move = ReturnType<typeof rangeOf>['moves'][number];

function Moves({ moves, months }: { moves: readonly Move[]; months: number }) {
  const colors = useColors();
  const width = (useWindowDimensions().width - 2 * GUTTER - 10) / 2;
  return (
    <View className="gap-3">
      <View className="flex-row justify-between">
        <Text className="font-label text-xs tracking-widest text-muted">BEST SET · THEN → NOW</Text>
        <Text className="font-label text-xs tracking-widest text-muted">{moves.length}</Text>
      </View>
      <View style={styles.grid}>
        {moves.map((move) => {
          const name = capitalise(EXERCISES[move.exercise].name);
          const unit = move.unit === 'seconds' ? 'SEC' : 'REPS';
          return (
            <View
              key={move.exercise}
              accessible
              accessibilityLabel={`${name}: best set from ${move.from} to ${move.to} ${move.unit}`}
              style={[styles.move, { width, borderColor: colors.line }]}
            >
              <View className="flex-row items-center justify-between">
                <FigureTile exercise={move.exercise} />
                <Text
                  className="font-label text-xs tracking-widest"
                  style={{ color: move.tone === 'up' ? colors.mark : colors.muted }}
                >
                  {move.gain}
                </Text>
              </View>
              <View className="gap-1.5">
                <Text className="font-sans text-[15px] text-soft">{name}</Text>
                <View className="flex-row items-end gap-1">
                  <Text className="font-sans text-xl font-light tracking-tight text-muted">
                    {move.from}
                  </Text>
                  <View className="pb-2">
                    <Icon name="arrow_forward" size={14} color={colors.subtle} />
                  </View>
                  <Text
                    maxFontSizeMultiplier={1}
                    className="font-sans text-[40px] font-extralight leading-none tracking-tighter text-chalk"
                  >
                    {move.to}
                  </Text>
                  <Text className="pb-1 font-label text-xs tracking-wider text-muted">{unit}</Text>
                </View>
              </View>
              <Sparkline points={move.points} months={months} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Sparkline({
  points,
  months,
}: {
  points: readonly { at: number; best: number }[];
  months: number;
}) {
  const colors = useColors();
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  const top = Math.max(1, ...points.map(({ best }) => best));
  const x = (at: number) => (months === 1 ? 66 : 3 + (at * 126) / (months - 1));
  const y = (best: number) => 52 - (best / top) * 46;
  const line = `M${points.map(({ at, best }) => `${x(at).toFixed(1)} ${y(best).toFixed(1)}`).join('L')}`;
  return (
    <Svg width="100%" height={56} viewBox="0 0 132 56" preserveAspectRatio="none">
      <Path
        d={`${line}L${x(last.at).toFixed(1)} 56L${x(first.at).toFixed(1)} 56Z`}
        fill={colors.accent}
        fillOpacity={colors === light ? 0.4 : 0.18}
      />
      <Path
        d={line}
        stroke={colors.mark}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </Svg>
  );
}
