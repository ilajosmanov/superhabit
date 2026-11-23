import { Link, useRouter, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { t } from 'i18next';

import { CIRCUIT_MAX, FREE_COMPLEX_CHALLENGES, fromShape, type Shape } from '@/challenges/builder';
import { summary } from '@/challenges/builder-view';
import { ONE_GO } from '@/challenges/one-go';
import { useColors } from '@/components/colors';
import { PrimaryButton } from '@/components/primary-button';
import { TextButton } from '@/components/text-button';
import { Sheet } from '@/components/sheet';
import { Tag } from '@/components/tag';
import { TonalButton } from '@/components/tonal-button';
import type { ExerciseId } from '@/exercises/registry';

import { ExerciseTile } from './exercise-tile';

type Tone = 'chalk' | 'soft' | 'faint';

function Bar({
  width,
  height,
  tone = 'chalk',
  opacity,
}: {
  width: number;
  height: number;
  tone?: Tone;
  opacity?: number;
}) {
  const colors = useColors();
  return (
    <View style={{ width, height, borderRadius: 2, backgroundColor: colors[tone], opacity }} />
  );
}

const PLOTS: Record<string, ReactNode> = {
  one: <Bar width={18} height={44} />,
  sets: (
    <View className="flex-row items-end" style={{ gap: 9 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Bar key={i} width={14} height={40} />
      ))}
    </View>
  ),
  circuit: (
    <View className="flex-row items-end" style={{ gap: 11 }}>
      {[0, 1, 2].map((round) => (
        <View key={round} className="flex-row items-end" style={{ gap: 3 }}>
          <Bar width={8} height={44} />
          <Bar width={8} height={28} tone="soft" />
          <Bar width={8} height={36} tone="faint" />
        </View>
      ))}
    </View>
  ),
  ladder: (
    <View className="flex-row items-end" style={{ gap: 4 }}>
      {[1, 2, 3, 4, 3, 2, 1].map((n, i) => (
        <Bar key={i} width={11} height={n * 12 + 4} />
      ))}
    </View>
  ),
  buildup: (
    <View className="flex-row items-end" style={{ gap: 1 }}>
      {Array.from({ length: 30 }, (_, i) => (
        <Bar
          key={i}
          width={3}
          height={Math.round(((10 + (40 * i) / 29) / 50) * 52)}
          opacity={i === 29 ? 1 : 0.22 + 0.5 * (i / 29)}
        />
      ))}
    </View>
  ),
};

const SHAPES: readonly Shape[] = ['one', 'sets', 'circuit', 'ladder', 'buildup'];

function Tile({
  href,
  onPress,
  name,
  line,
  plot,
  pro = false,
}: {
  name: string;
  line: string;
  plot: ReactNode;
  pro?: boolean;
} & ({ href: Href; onPress?: never } | { href?: never; onPress: () => void })) {
  const colors = useColors();
  const tile = (
    <Pressable
      accessibilityRole={href ? 'link' : 'button'}
      accessibilityLabel={t(
        pro ? 'challenges:shapes.tileLabelPro' : 'challenges:shapes.tileLabel',
        {
          name,
          line: line.toLowerCase(),
        },
      )}
      onPress={onPress}
      android_ripple={{ color: colors.surface }}
      className="h-[172px] justify-between p-4 ios:active:opacity-70"
    >
      <View className="h-14 justify-end" importantForAccessibility="no-hide-descendants">
        {plot}
      </View>
      {pro && (
        <View className="absolute top-4 right-4">
          <Tag label={t('challenges:shapes.pro')} />
        </View>
      )}
      <View className="gap-1.5">
        <Text className="font-sans text-lg tracking-tight text-chalk">{name}</Text>
        <Text className="font-label text-xs tracking-widest text-muted">{line}</Text>
      </View>
    </Pressable>
  );
  return (
    <View
      className="overflow-hidden rounded-[20px] border border-line"
      style={{ width: '48.4%', opacity: pro ? 0.45 : 1 }}
    >
      {href ? (
        <Link href={href} push asChild>
          {tile}
        </Link>
      ) : (
        tile
      )}
    </View>
  );
}

const toggled = (picked: readonly ExerciseId[], exercise: ExerciseId) =>
  picked.includes(exercise)
    ? picked.filter((e) => e !== exercise)
    : picked.length < CIRCUIT_MAX
      ? [...picked, exercise]
      : picked;

export function ExercisePicker({
  shape,
  picked,
  choices = ONE_GO,
  onPicked,
  onPick,
}: {
  shape: Shape;
  picked: readonly ExerciseId[];
  choices?: readonly ExerciseId[];
  onPicked: (picked: readonly ExerciseId[]) => void;
  onPick: (exercises: readonly [ExerciseId]) => void;
}) {
  const circuit = shape === 'circuit';
  const [first, ...more] = picked;
  const moves =
    circuit && first && more.length > 0 ? summary(fromShape('circuit', [first, ...more])).moves : 0;
  return (
    <>
      <View className="gap-1">
        <Text className="font-sans text-[22px] tracking-tight text-chalk">
          {circuit ? t('challenges:shapes.whichInOrder') : t('challenges:shapes.which')}
        </Text>
        <Text className="font-label text-xs tracking-widest text-muted">
          {!circuit
            ? t('challenges:shapes.setNext')
            : moves > 0
              ? t('challenges:shapes.upToMoves', { max: CIRCUIT_MAX, moves })
              : t('challenges:shapes.upToDrop', { max: CIRCUIT_MAX })}
        </Text>
      </View>
      <View className="flex-row flex-wrap" style={{ gap: 8 }}>
        {choices.map((exercise) => (
          <ExerciseTile
            key={exercise}
            exercise={exercise}
            order={circuit ? picked.indexOf(exercise) + 1 : undefined}
            onPress={() => (circuit ? onPicked(toggled(picked, exercise)) : onPick([exercise]))}
          />
        ))}
      </View>
    </>
  );
}

export function CircuitButton({
  picked,
  onBuild,
}: {
  picked: readonly ExerciseId[];
  onBuild: (exercises: readonly [ExerciseId, ...ExerciseId[]]) => void;
}) {
  const [first, ...more] = picked;
  return (
    <PrimaryButton
      label={
        more.length === 0
          ? t('challenges:shapes.pickTwo')
          : t('challenges:shapes.buildCircuit', { count: picked.length })
      }
      disabled={more.length === 0}
      onPress={() => first && onBuild([first, ...more])}
    />
  );
}

export function ShapeTiles({
  onPick,
  except,
  locked = [],
  children,
}: {
  onPick: (shape: Shape) => void;
  except?: Shape;
  locked?: readonly Shape[];
  children?: ReactNode;
}) {
  return (
    <View className="flex-row flex-wrap justify-between" style={{ rowGap: 12 }}>
      {SHAPES.filter((key) => key !== except).map((key) => (
        <Tile
          key={key}
          onPress={() => onPick(key)}
          name={t(`challenges:shapes.${key}.name`)}
          line={t(`challenges:shapes.${key}.line`)}
          plot={PLOTS[key]}
          pro={locked.includes(key)}
        />
      ))}
      {children}
    </View>
  );
}

function ExercisesSheet({ shape, onClose }: { shape: Shape; onClose: () => void }) {
  const router = useRouter();
  const [picked, setPicked] = useState<readonly ExerciseId[]>([]);
  const build = (exercises: readonly ExerciseId[]) => {
    onClose();
    router.push({ pathname: '/build', params: { shape, exercises: exercises.join(',') } });
  };
  return (
    <Sheet
      open
      onDismiss={onClose}
      footer={shape === 'circuit' ? <CircuitButton picked={picked} onBuild={build} /> : undefined}
    >
      <ExercisePicker shape={shape} picked={picked} onPicked={setPicked} onPick={build} />
    </Sheet>
  );
}

const COMPLEX_SHAPES: readonly Shape[] = ['circuit', 'ladder'];

export function ShapePicker({ ours, taken }: { ours: readonly string[]; taken: number | null }) {
  const [shape, setShape] = useState<Shape | null>(null);
  const router = useRouter();
  const colors = useColors();
  const full = taken !== null && taken >= FREE_COMPLEX_CHALLENGES;
  const seePro = () => router.push({ pathname: '/pro', params: { from: 'builder' } });
  return (
    <View className="gap-4">
      {full && (
        <View className="items-start gap-1 rounded-2xl bg-surface p-4">
          <Text className="font-sans text-base text-chalk">
            {t('challenges:shapes.limitTitle', { count: FREE_COMPLEX_CHALLENGES })}
          </Text>
          <Text className="font-sans text-sm text-muted">{t('challenges:shapes.limitText')}</Text>
          <View className="mt-2 flex-row items-center gap-2">
            <TonalButton
              label={t('challenges:shapes.seePro')}
              icon="all_inclusive"
              onPress={seePro}
            />
            <TextButton
              label={t('challenges:shapes.mine')}
              trailing="arrow_forward"
              color={colors.mark}
              onPress={() => router.dismissTo('/challenges')}
            />
          </View>
        </View>
      )}
      <ShapeTiles
        onPick={(picked) => (full && COMPLEX_SHAPES.includes(picked) ? seePro() : setShape(picked))}
        locked={full ? COMPLEX_SHAPES : []}
      >
        {shape && <ExercisesSheet key={shape} shape={shape} onClose={() => setShape(null)} />}
        <Tile
          href={{ pathname: '/create', params: { from: 'ours' } }}
          name={t('challenges:shapes.fromOurs')}
          line={t('challenges:shapes.copyChange')}
          plot={
            <View className="gap-1.5">
              {ours.slice(0, 2).map((name, i) => (
                <Text
                  key={name}
                  numberOfLines={1}
                  className={`border-b border-line pb-1 font-sans text-[13px] ${i === 0 ? 'text-faint' : 'text-soft'}`}
                >
                  {name}
                </Text>
              ))}
            </View>
          }
        />
      </ShapeTiles>
    </View>
  );
}
