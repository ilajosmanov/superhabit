import { useState } from 'react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { Numeral } from './numeral';
import { RepChart } from './rep-chart';
import { isHold } from '@/challenges/hold';
import { setDetail } from '@/challenges/set-detail';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { TonalButton } from '@/components/tonal-button';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { exerciseName, exerciseText } from '@/workout/exercise-words';
import { countsAt, depthText } from '@/lib/depth';
import { mss } from '@/lib/duration';
import { capitalise } from '@/lib/text';
import { reached, type Goal } from '@/workout/plan/plan';

const seconds = (ms: number) => t('challenges:sheet.seconds', { value: (ms / 1000).toFixed(1) });

export function SetSheet({
  exercise,
  goal,
  kicker,
  kept,
  onPlay,
  noVideo,
  onDismiss,
}: {
  exercise: ExerciseId;
  goal: Goal;
  kicker: string;
  kept: Parameters<typeof setDetail>[0];
  onPlay?: () => void;
  noVideo?: string;
  onDismiss: () => void;
}) {
  const colors = useColors();
  const [picked, setPicked] = useState<number | null>(null);
  const { gauge } = EXERCISES[exercise];
  const hold = isHold(exercise);
  const detail = setDetail(kept, gauge);
  const of =
    goal.type === 'max'
      ? t('challenges:sheet.max')
      : t('challenges:sheet.of', { goal: goal.type === 'reps' ? goal.n : mss(goal.n) });
  const charted = gauge && detail.attempts.some(({ depth }) => depth !== null);
  const rep = picked === null ? null : detail.attempts.at(picked);
  const numbers: { n: string; label: string; warn?: boolean }[] = hold
    ? [
        {
          n: String(detail.noReps),
          label: t('challenges:sheet.breaks', { count: detail.noReps }),
          warn: detail.noReps > 0,
        },
      ]
    : detail.reps === 0
      ? []
      : [
          ...(detail.deepest === null
            ? []
            : [{ n: depthText(detail.deepest), label: t('challenges:sheet.deepest') }]),
          ...(detail.downMs === null
            ? []
            : [{ n: seconds(detail.downMs), label: t('challenges:sheet.down') }]),
          ...(detail.upMs === null
            ? []
            : [{ n: seconds(detail.upMs), label: t('challenges:sheet.up') }]),
          ...(detail.repMs === null
            ? []
            : [{ n: seconds(detail.repMs), label: t('challenges:sheet.aRep') }]),
        ];
  return (
    <Sheet
      open
      onDismiss={onDismiss}
      footer={
        onPlay ? (
          <TonalButton wide icon="play_arrow" label={t('challenges:sheet.play')} onPress={onPlay} />
        ) : (
          noVideo && (
            <View className="flex-row items-center justify-center gap-2 py-3">
              <Icon name="videocam_off" size={16} color={colors.muted} />
              <Text className="font-label text-xs tracking-widest text-muted">{noVideo}</Text>
            </View>
          )
        )
      }
    >
      <View className="gap-2">
        <Text className="font-label text-xs tracking-widest text-muted">{kicker}</Text>
        <Text accessibilityRole="header" className="font-sans text-3xl font-light text-chalk">
          {capitalise(exerciseName(exercise))}
        </Text>
      </View>

      <Numeral
        n={hold ? mss(Math.floor(detail.heldMs / 1000)) : detail.reps}
        labels={[of, hold ? t('challenges:sheet.held') : t('challenges:sheet.cleanReps')]}
        met={reached(goal, detail)}
      />

      {charted && (
        <View className="gap-2.5">
          <View className="flex-row justify-between">
            <Text className="font-label text-xs tracking-widest text-muted">
              {t('challenges:sheet.depthByRep')}
            </Text>
            <Text className="font-label text-xs tracking-widest text-muted">
              {t('challenges:sheet.counts', { at: countsAt(gauge) })}
            </Text>
          </View>
          <RepChart
            attempts={detail.attempts}
            gauge={gauge}
            selected={picked}
            onSelect={setPicked}
          />
          <View accessibilityLiveRegion="polite" className="min-h-12 gap-1">
            {rep && picked !== null ? (
              <>
                <Text className="font-label text-xs tracking-widest text-chalk">
                  <Text style={{ color: rep.counted ? colors.mark : colors.warn }}>
                    {t('challenges:sheet.rep', { n: picked + 1 })}
                  </Text>
                  {[
                    rep.depth === null ? null : depthText(rep.depth),
                    rep.bottomMs === null
                      ? null
                      : t('challenges:sheet.downTime', {
                          time: seconds(rep.bottomMs - rep.startMs),
                        }),
                    rep.bottomMs === null
                      ? null
                      : t('challenges:sheet.upTime', { time: seconds(rep.endMs - rep.bottomMs) }),
                  ]
                    .filter((part) => part !== null)
                    .map((part) => ` · ${part}`)
                    .join('')}
                </Text>
                <Text className="font-sans text-base text-soft">
                  {(rep.cue && exerciseText(rep.cue)) ??
                    (rep.counted
                      ? t('challenges:sheet.counted')
                      : t('challenges:sheet.notCounted'))}
                </Text>
              </>
            ) : (
              <Text className="font-label text-xs tracking-widest text-muted">
                {t('challenges:sheet.tapBar')}
              </Text>
            )}
          </View>
        </View>
      )}

      {numbers.length > 0 && (
        <View className="flex-row gap-3">
          {numbers.map(({ n, label, warn }) => (
            <View key={label} className="flex-1 gap-2">
              <Text
                className="font-sans text-4xl font-extralight tracking-tight"
                style={{ color: warn ? colors.warn : colors.chalk }}
              >
                {n}
              </Text>
              <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
            </View>
          ))}
        </View>
      )}

      {!hold && detail.misses.length > 0 && (
        <View>
          <Text className="pb-2 font-label text-xs tracking-widest" style={{ color: colors.warn }}>
            {t('challenges:sheet.noReps', { count: detail.misses.length })}
          </Text>
          {detail.misses.map(({ n, cue, depth }) => (
            <View
              key={n}
              accessible
              accessibilityLabel={
                cue
                  ? t('challenges:sheet.missLabelCue', { n, cue })
                  : t('challenges:sheet.missLabel', { n })
              }
              className="flex-row items-baseline gap-3 border-t border-line py-3"
            >
              <Text
                className="w-14 font-label text-xs tracking-widest"
                style={{ color: colors.warn }}
              >
                {t('challenges:sheet.rep', { n })}
              </Text>
              <Text className="flex-1 font-sans text-base text-soft">
                {cue ?? t('challenges:sheet.notCounted')}
              </Text>
              {depth !== null && (
                <Text className="font-label text-xs tracking-wide text-muted">
                  {depthText(depth)}
                </Text>
              )}
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}
