import { Pressable, Text, View } from 'react-native';

import {
  canBuildUp,
  ladderTable,
  partPlacement,
  partGrows,
  phoneWay,
  roundRest,
  enterLadder,
  leaveLadder,
  setBuildUp,
  setLadder,
  setRoundRest,
  setRounds,
  type At,
  type Draft,
} from '@/challenges/builder';
import type { Part } from '@/workout/plan/plan';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { Segments } from '@/components/segments';
import { EXERCISES } from '@/exercises/registry';
import { capitalise } from '@/lib/text';
import { rungs } from '@/workout/plan/resolve';

import { AmountSlider } from './amount-slider';

const mono = 'font-mono text-xs tracking-widest text-muted';
const KINDS = ['sets', 'ladder'] as const;
const DAYS = ['steady', 'buildup'] as const;
const SHAPES = ['up', 'updown', 'down'] as const;
// Short: M3 draws a tick in the picked segment, and three must fit a 360dp phone.
const SHAPE_NAME = { up: 'Up', updown: 'Up-down', down: 'Down' } as const;

/**
 * Design 25d: a part's rounds, in the welcome cards' words. Each day: sets (or a circuit's rounds) the same
 * every time, or a ladder (up, up and down, or down) drawn to scale. Over the days: steady, or building up.
 * Then a coach's table (a row per exercise, a number per round in the same columns), the count, the rest
 * between them, remove the part.
 */
export function RoundsPage({
  draft,
  part: p,
  before,
  onChange,
  onLadder,
  onRow,
  kindLocked = false,
}: {
  draft: Draft;
  part: number;
  /** The part as it was before a tap made it a ladder, so tapping Same gives it back. */
  before?: Part;
  onChange: (next: (d: Draft) => Draft) => void;
  /** About to become a ladder, from this part. */
  onLadder: (before: Part) => void;
  onRow: (at: At) => void;
  /** Sets or Ladder, whichever it isn't, shows but is off (the free limit). */
  kindLocked?: boolean;
}) {
  const colors = useColors();
  const part = draft.parts[p];
  if (!part) return null;
  const ladder = part.ladder;
  const columns = ladder ? rungs(ladder) : Array.from({ length: part.rounds }, (_, i) => i + 1);
  const peak = Math.max(...columns);
  const placement = partPlacement(draft, p);
  const table = ladder ? ladderTable(draft, p) : null;
  const rows = part.steps.flatMap((row, step) =>
    row.exercise === 'rest' ? [] : [{ row, at: { part: p, step } }],
  );
  const rest = roundRest(draft, p);
  const value = ladder ? ladder.top : part.rounds;
  const min = ladder ? 2 : 1;
  const gap = columns.length > 12 ? 1 : 4;
  // One exercise repeats as sets; several go round as a circuit.
  const unit = ladder ? 'RUNG' : rows.length > 1 ? 'ROUND' : 'SET';
  const grows = partGrows(draft, p);
  const once = !ladder && part.rounds === 1;

  const setValue = (n: number) => {
    if (n === value) return false;
    onChange((d) => (ladder ? setLadder(d, p, { ...ladder, top: n }) : setRounds(d, p, n)));
    return true;
  };
  const setRest = (n: number) => {
    if (n === rest) return false;
    onChange((d) => setRoundRest(d, p, n));
    return true;
  };

  return (
    <>
      <View className="flex-row items-center gap-3.5">
        <View className="size-11 items-center justify-center rounded-xl border border-edge">
          <Icon name={ladder ? 'stairs' : 'repeat'} size={24} />
        </View>
        <View className="flex-1 gap-1">
          <Text className="font-sans text-[22px] tracking-tight text-chalk">Part {p + 1}</Text>
          <Text className={mono} style={placement === 'moves' ? { color: colors.mark } : undefined}>
            PHONE {phoneWay(draft, p)}
          </Text>
        </View>
      </View>

      <View className="gap-2">
        <Text className={mono}>EACH DAY</Text>
        <Segments
          choices={KINDS}
          value={ladder ? 'ladder' : 'sets'}
          label={(k) => (k === 'ladder' ? 'Ladder' : rows.length > 1 ? 'Rounds' : 'Sets')}
          disabled={kindLocked ? KINDS.filter((k) => k !== (ladder ? 'ladder' : 'sets')) : []}
          onChange={(k) => {
            if (k === 'ladder') onLadder(part);
            onChange((d) => (k === 'ladder' ? enterLadder(d, p) : leaveLadder(d, p, before)));
          }}
        />
      </View>

      {ladder && (
        <>
          <Segments
            choices={SHAPES}
            value={ladder.shape}
            label={(s) => SHAPE_NAME[s]}
            onChange={(shape) => onChange((d) => setLadder(d, p, { ...ladder, shape }))}
          />
          <View
            accessible
            accessibilityLabel={`Rungs: ${columns.join(', ')}`}
            className="h-32 flex-row items-end border-b border-line pb-1.5"
            style={{ gap }}
          >
            {columns.map((n, i) => (
              <View key={i} className="flex-1 items-center gap-1">
                <View
                  className="w-full rounded-sm"
                  style={{
                    height: Math.round((n / peak) * 96),
                    backgroundColor: colors.chalk,
                    opacity: 0.35 + 0.6 * (n / peak),
                  }}
                />
                <Text className="font-mono text-[11px] text-muted">{n}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {/* Ladders don't grow yet; a part that can't, for want of training days, isn't offered it. */}
      {!ladder && (grows || canBuildUp(draft, p)) && (
        <View className="gap-2">
          <Text className={mono}>OVER THE DAYS</Text>
          <Segments
            choices={DAYS}
            value={grows ? 'buildup' : 'steady'}
            label={(k) => (k === 'buildup' ? 'Build up' : 'Steady')}
            onChange={(k) => onChange((d) => setBuildUp(d, p, k === 'buildup'))}
          />
        </View>
      )}

      <View>
        {rows.map(({ row, at }, r) => {
          const goal = row.goal;
          // Only a ladder's numbers change from round to round; sets repeat what the label says.
          const cells = table?.[r];
          const label =
            goal.type === 'rung'
              ? `RUNG × ${goal.step}`
              : goal.type === 'opposite'
                ? `OPPOSITE × ${goal.step}`
                : goal.type === 'max'
                  ? 'MAX EVERY ROUND'
                  : goal.last !== undefined
                    ? `${goal.n} → ${goal.last} BY THE END`
                    : `${goal.n} EVERY ${unit}`;
          const name = capitalise(EXERCISES[row.exercise].name);
          return (
            <Pressable
              key={at.step}
              accessibilityRole="button"
              accessibilityLabel={`${name}: ${cells ? cells.join(', ') : label.toLowerCase()}. Edit`}
              onPress={() => onRow(at)}
              className="gap-2 border-b border-line py-3"
            >
              <View className="flex-row items-center gap-3">
                <ExerciseFigure exercise={row.exercise} size={26} />
                <Text className="flex-1 font-sans text-base text-chalk">{name}</Text>
                <Text className={mono}>{label}</Text>
              </View>
              {cells && (
                <View
                  className="flex-row"
                  style={{ gap }}
                  importantForAccessibility="no-hide-descendants"
                >
                  {cells.map((v, i) => (
                    <Text
                      key={i}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.6}
                      className="flex-1 text-center font-mono text-soft"
                      // Pinned: a size that changes with the rung count moves what's under it.
                      style={{ fontSize: 11, lineHeight: 14 }}
                    >
                      {v === 'max' ? 'M' : v}
                    </Text>
                  ))}
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      <View className="gap-1">
        <View className="flex-row justify-between">
          <Text className={mono}>{ladder ? 'TOP RUNG' : `${unit}S`}</Text>
          <Text className={mono} style={{ color: colors.chalk }}>
            {value}
          </Text>
        </View>
        <AmountSlider
          // Two controls on two scales: one slider moved between them would glide to its new place.
          key={ladder ? 'top' : 'rounds'}
          name={ladder ? 'Top rung' : `${capitalise(unit.toLowerCase())}s`}
          value={value}
          min={min}
          // shortcut: 20 rounds holds the longest of ours; widen it (or type rounds) if people ask for more.
          max={ladder ? 10 : 20}
          step={1}
          onChange={(next) => setValue(Math.round(next))}
        />
      </View>

      {/* A one-round part has nothing to rest between (its rest after it is on the spine): the slider
          stays, greyed, so a second set doesn't push a new one onto the page. */}
      <View className="gap-1">
        <View className="flex-row justify-between">
          <Text className={mono}>REST BETWEEN {unit}S</Text>
          <Text className={mono} style={once ? undefined : { color: colors.chalk }}>
            {once ? `ONE ${unit}` : rest ? `${rest}s` : 'NONE'}
          </Text>
        </View>
        <AmountSlider
          name={`Rest between ${unit.toLowerCase()}s, seconds`}
          value={once ? 0 : rest}
          disabled={once}
          min={0}
          max={120}
          step={5}
          onChange={(next) => setRest(Math.round(next))}
        />
      </View>
    </>
  );
}
