import { useSelector } from '@xstate/react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { useSession } from './session-state';

import { exerciseText } from '@/workout/exercise-words';
import { heldSeconds } from '@/workout/session/session-view';

import { EXERCISES, type BodyPart } from '@/exercises/registry';

import { CHIP_FILL, SecondaryButton } from './controls';
import { IconButton } from '@/components/icon-button';
import { PrimaryButton } from '@/components/primary-button';
import { depthText, type Gauge } from '@/lib/depth';
import { DepthGauge } from './depth-gauge';
import { Header, type PlatterProps } from './platter-header';
import { partLabel } from './position-check';
import { RepCount } from './rep-count';

function Segments({
  reps,
  target,
  most,
  showTarget,
}: {
  reps: number;
  target: number;
  most: number;
  showTarget: boolean;
}) {
  if (!Number.isFinite(target)) return null;
  return (
    <View className="flex-row items-center gap-2">
      {target <= most ? (
        <View className="flex-1 flex-row gap-1">
          {Array.from({ length: target }, (_, i) => (
            <View
              key={i}
              className={`h-2 flex-1 rounded ${i < reps ? 'bg-accent' : 'bg-chalk/14'}`}
            />
          ))}
        </View>
      ) : (
        <View className="h-2 flex-1 overflow-hidden rounded bg-chalk/14">
          <View
            className="h-2 rounded bg-accent"
            style={{ width: `${Math.min(100, (reps / target) * 100)}%` }}
          />
        </View>
      )}
      {showTarget && (
        <Text
          maxFontSizeMultiplier={1.3}
          className="font-label text-xs font-medium tracking-widest text-muted"
        >
          {t('workout:count.ofTargetShort', { target })}
        </Text>
      )}
    </View>
  );
}

function NoRepCard({ cue, depth, gauge }: { cue: string | null; depth: number; gauge: Gauge }) {
  return (
    <View accessibilityLiveRegion="polite" className="gap-1 rounded-2xl bg-warn/16 px-3 py-2.5">
      <Text className="font-sans text-lg leading-tight text-chalk">
        {cue ? exerciseText(cue) : t('workout:live.noRep')}
      </Text>
      <Text className="font-label text-xs font-medium tracking-wider text-warn">
        {t('workout:live.noRepShort', { depth: depthText(depth), target: depthText(gauge.down) })}
      </Text>
    </View>
  );
}

function LostCard({ ready, missing }: { ready: string; missing: readonly BodyPart[] }) {
  return (
    <View accessibilityLiveRegion="polite" className="gap-1 rounded-2xl bg-chalk/8 px-3 py-2.5">
      <Text className="font-sans text-lg leading-tight text-chalk">
        {t('workout:live.keepCounting', { ready })}
      </Text>
      {missing.length > 0 && (
        <Text className="font-label text-xs font-medium tracking-wider text-soft">
          {t('workout:live.outOfFrame', {
            parts: missing.map(partLabel).join(', ').toUpperCase(),
          })}
        </Text>
      )}
    </View>
  );
}

export function LiveSet(props: PlatterProps) {
  const { view, landscape, angle, lowest, onPause, onEndSet } = props;
  const { reps, target, unit, call, flash, gauge } = view;
  const lost = view.waiting;
  const noRep = call && !call.counted ? call : null;
  const bare = landscape && gauge !== null && !lost;
  const count = <LiveCount view={view} landscape={landscape} bare={bare} />;
  const segments = unit === 'reps' && (
    <Segments
      reps={reps}
      target={target}
      most={landscape ? (bare ? 10 : 15) : 30}
      showTarget={bare}
    />
  );
  const depth = !lost && gauge && (
    <DepthGauge
      angle={angle}
      lowest={lowest}
      gauge={gauge}
      warn={noRep !== null && flash === 'noRep'}
      lastDepth={call?.depth ?? null}
      track={landscape ? 'flex-1' : 'h-22'}
    />
  );
  const card = lost ? (
    <LostCard ready={EXERCISES[view.exercise].ready} missing={view.missing} />
  ) : (
    noRep &&
    noRep.depth !== null &&
    gauge && <NoRepCard cue={noRep.cue} depth={noRep.depth} gauge={gauge} />
  );
  const height = landscape ? 'h-11' : 'h-12';

  return (
    <>
      <Header {...props} />
      {landscape ? (
        <View className="min-h-0 flex-1 flex-row gap-3">
          <View className="flex-1 gap-2.5">
            {count}
            {segments}
            {card}
          </View>
          {depth}
        </View>
      ) : (
        <>
          <View className="flex-row items-end justify-between">
            {count}
            {depth}
          </View>
          {segments}
          {card}
        </>
      )}
      <View className={`flex-row gap-2 ${landscape ? '' : 'mt-1'}`}>
        <IconButton icon="pause" label={t('workout:pause')} fill={CHIP_FILL} onPress={onPause} />
        <EndSetButton view={view} onPress={onEndSet} className={`flex-1 ${height}`} />
      </View>
    </>
  );
}

function LiveCount({
  view,
  landscape,
  bare,
}: Pick<PlatterProps, 'view' | 'landscape'> & { bare: boolean }) {
  const heldS = useSelector(useSession(), heldSeconds);
  const amount = view.unit === 'seconds' ? heldS : view.reps;
  const goal = view.unit === 'seconds' ? view.goalS : view.target;
  const wide = Math.max(amount, Number.isFinite(goal) ? goal : 0) >= 100;
  return (
    <RepCount
      reps={amount}
      target={goal}
      unit={view.unit}
      size={landscape && wide ? 'md' : 'lg'}
      bare={bare}
      flash={view.flash === 'rep'}
    />
  );
}

function EndSetButton({
  view,
  onPress,
  className,
}: Pick<PlatterProps, 'view'> & {
  onPress: () => void;
  className: string;
}) {
  const heldS = useSelector(useSession(), heldSeconds);
  const label =
    view.unit === 'seconds'
      ? t('workout:live.endSetSeconds', { count: heldS })
      : view.waiting
        ? t('workout:live.endSetReps', { count: view.reps })
        : t('workout:live.endSet');
  return view.waiting ? (
    <PrimaryButton onPress={onPress} label={label} className={className} />
  ) : (
    <SecondaryButton onPress={onPress} label={label} className={className} />
  );
}
