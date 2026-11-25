import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  canBuildUp,
  canPartTest,
  defaultsOf,
  differs,
  roundRest,
  ROUNDS_MAX,
  setBuildUp,
  setOrder,
  setPartClimbs,
  setPartTest,
  setRoundRest,
  setRounds,
  type At,
  type Draft,
} from '@/challenges/builder';
import { ladderTable, partPlacement, phoneWay } from '@/challenges/builder-view';
import { SwitchRow } from '@/components/switch-row';
import type { Part } from '@/workout/plan/plan';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { ExerciseFigure } from '@/components/illustrations';
import { Segments } from '@/components/segments';
import { exerciseName } from '@/workout/exercise-words';
import { capitalise } from '@/lib/text';
import { rungs } from '@/workout/plan/resolve';

import { AmountSlider } from './amount-slider';

const mono = 'font-label text-xs tracking-widest text-muted';
const EACH = ['same', 'climbs'] as const;
const DAYS = ['steady', 'buildup'] as const;
const SHAPES = ['up', 'updown', 'down'] as const;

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
  before?: Part;
  onChange: (next: (d: Draft) => Draft) => void;
  onLadder: (before: Part) => void;
  onRow: (at: At) => void;
  kindLocked?: boolean;
}) {
  const colors = useColors();
  const { t } = useTranslation('challenges');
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
  const each = ladder ? 'rung' : rows.length > 1 ? 'round' : 'set';
  const unit = t(`rounds.unit.${each}`);
  const defaults = defaultsOf(part);
  const once = !ladder && part.rounds === 1;
  const kind = ladder ? 'climbs' : 'same';

  const setValue = (n: number) => {
    if (n === value) return false;
    onChange((d) => (ladder ? setOrder(d, p, { ...ladder, top: n }) : setRounds(d, p, n)));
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
          <Text className="font-sans text-[22px] tracking-tight text-chalk">
            {t('rounds.part', { number: p + 1 })}
          </Text>
          <Text className={mono} style={placement === 'moves' ? { color: colors.mark } : undefined}>
            {t('rounds.phone', { way: phoneWay(draft, p) })}
          </Text>
        </View>
      </View>

      <View className="gap-2">
        <Text className={mono}>{t('row.each', { each: unit })}</Text>
        <Segments
          choices={EACH}
          value={defaults.climbs ? 'climbs' : 'same'}
          label={(k) => (k === 'climbs' ? t('row.climbs') : t('row.same'))}
          disabled={kindLocked ? EACH.filter((k) => k !== kind) : []}
          onChange={(k) => {
            if (k === 'climbs' && !ladder) onLadder(part);
            onChange((d) => setPartClimbs(d, p, k === 'climbs', before));
          }}
        />
      </View>

      {ladder && (
        <>
          <Segments
            choices={SHAPES}
            value={ladder.shape}
            label={(s) => t(`rounds.shape.${s}`)}
            onChange={(shape) => onChange((d) => setOrder(d, p, { ...ladder, shape }))}
          />
          <View
            accessible
            accessibilityLabel={t('rounds.rungsLabel', {
              count: columns.length,
              shape: t(`rounds.shape.${ladder.shape}`).toLowerCase(),
            })}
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
              </View>
            ))}
          </View>
        </>
      )}

      {(defaults.grows || canBuildUp(draft, p)) && (
        <View className="gap-2">
          <Text className={mono}>{t('row.overDays')}</Text>
          <Segments
            choices={DAYS}
            value={defaults.grows ? 'buildup' : 'steady'}
            label={(k) => (k === 'buildup' ? t('row.buildUp') : t('row.steady'))}
            onChange={(k) => onChange((d) => setBuildUp(d, p, k === 'buildup'))}
          />
        </View>
      )}

      {(defaults.test || canPartTest(draft, p)) && !draft.dailyTotal && (
        <SwitchRow
          label={t('row.lastDayMax')}
          note={
            defaults.test ? t(ladder ? 'rounds.testOnLadder' : 'rounds.testOn') : t('row.testOff')
          }
          value={defaults.test === true}
          onChange={(on) => onChange((d) => setPartTest(d, p, on))}
        />
      )}

      <View>
        {rows.map(({ row, at }, r) => {
          const goal = row.goal;
          const cells = table?.[r];
          const label = [
            goal.type === 'max'
              ? t('rounds.maxEvery', { unit })
              : goal.climb !== undefined
                ? goal.last !== undefined
                  ? t('rounds.climbFromTo', { from: goal.n, to: goal.last, climb: goal.climb })
                  : t('rounds.climbFrom', { from: goal.n, climb: goal.climb })
                : goal.last !== undefined
                  ? t('rounds.growsTo', { from: goal.n, to: goal.last })
                  : t('rounds.every', { n: goal.n, unit }),
            differs(draft, at) ? t('rounds.exception') : null,
          ]
            .filter(Boolean)
            .join(' · ');
          const name = capitalise(exerciseName(row.exercise));
          return (
            <Pressable
              key={at.step}
              accessibilityRole="button"
              accessibilityLabel={t('rounds.rowLabel', {
                name,
                what: cells ? cells.join(', ') : label.toLowerCase(),
              })}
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
                      className="flex-1 text-center font-label text-soft"
                      style={{ fontSize: 11, lineHeight: 14 }}
                    >
                      {v === 'max' ? t('rounds.maxCell') : v}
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
          <Text className={mono}>
            {ladder?.shape === 'updown' ? t('rounds.toTop') : t(`rounds.units.${each}`)}
          </Text>
          <Text className={mono} style={{ color: colors.chalk }}>
            {ladder?.shape === 'updown'
              ? t('rounds.inAll', { value, count: columns.length })
              : value}
          </Text>
        </View>
        <AmountSlider
          key={ladder ? 'top' : 'rounds'}
          name={ladder?.shape === 'updown' ? t('rounds.toTopName') : t(`rounds.unitsName.${each}`)}
          value={value}
          min={min}
          max={ROUNDS_MAX}
          step={1}
          onChange={(next) => setValue(Math.round(next))}
        />
      </View>

      <View className="gap-1">
        <View className="flex-row justify-between">
          <Text className={mono}>{t(`rounds.restBetween.${each}`)}</Text>
          <Text className={mono} style={once ? undefined : { color: colors.chalk }}>
            {once
              ? t(`rounds.one.${each}`)
              : rest
                ? t('rounds.restSeconds', { count: rest })
                : t('rounds.none')}
          </Text>
        </View>
        <AmountSlider
          name={t(`rounds.restName.${each}`)}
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
