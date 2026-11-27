import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlimpseShape } from './shape';
import { MIN_TRAINED_DAYS } from '@/coach/month';
import { notEnoughLine } from '@/coach/month-view';
import { useColors } from '@/components/colors';
import { ArmFigure } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { light } from '@/theme';

const RISE = [22, 26, 25, 30, 34, 38, 44, 52];
const ROUNDS = [[], [1, 3], [0, 2, 3, 4]].map((missed) =>
  Array.from({ length: 5 }, (_, i) => missed.includes(i)),
);

const styles = StyleSheet.create({
  mark: { flex: 1, height: 8, borderRadius: 4 },
  tile: { flex: 1, gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stroke: { height: 6, borderRadius: 3 },
  bars: { height: 56, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  bar: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  rounds: { height: 56, justifyContent: 'flex-end', gap: 4 },
  row: { flexDirection: 'row', gap: 4 },
  round: { flex: 1, height: 16, borderRadius: 4 },
});

function Tile({ sign, width, children }: { sign: string; width: number; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.tile, { borderColor: colors.line }]}>
      <View style={styles.heading}>
        <Text className="font-label text-xs text-muted">{sign}</Text>
        <View style={[styles.stroke, { width, backgroundColor: colors.line }]} />
      </View>
      {children}
    </View>
  );
}

function Glimpse() {
  const colors = useColors();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      className="mt-6 flex-1 overflow-hidden"
    >
      <View className="items-center gap-4" style={{ opacity: colors === light ? 0.6 : 0.75 }}>
        <GlimpseShape />
        <View className="flex-row gap-2.5 self-stretch">
          <Tile sign="▲" width={64}>
            <View style={styles.bars}>
              {RISE.map((height, i) => (
                <View key={i} style={[styles.bar, { height, backgroundColor: colors.edge }]} />
              ))}
            </View>
          </Tile>
          <Tile sign="▼" width={52}>
            <View style={styles.rounds}>
              {ROUNDS.map((row, r) => (
                <View key={r} style={styles.row}>
                  {row.map((missed, i) => (
                    <View
                      key={i}
                      style={[
                        styles.round,
                        missed
                          ? { borderWidth: 1.5, borderColor: colors.edge }
                          : { backgroundColor: colors.edge },
                      ]}
                    />
                  ))}
                </View>
              ))}
            </View>
          </Tile>
        </View>
        <View
          className="flex-row items-center gap-3.5 self-stretch rounded-2xl p-4"
          style={{ backgroundColor: `${colors.line}66` }}
        >
          <ArmFigure size={28} color={colors.muted} weight={1.6} />
          <View className="flex-1 gap-1.5">
            <View className="h-2 w-30 rounded bg-edge" />
            <View className="h-1.25 w-21 rounded bg-line" />
          </View>
          <View className="h-6.5 w-9 rounded-md bg-line" />
        </View>
      </View>
      <View
        className="absolute inset-x-0 bottom-0 h-1/2"
        style={{
          backgroundImage: `linear-gradient(180deg, ${colors.ground}00 0%, ${colors.ground} 100%)`,
        }}
      />
    </View>
  );
}

function EmptyCoach({
  label,
  card,
  action,
}: {
  label: string;
  card: ReactNode;
  action: ReactNode;
}) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-ground px-6 pt-6" style={{ paddingBottom: bottom + 16 }}>
      <View className="flex-row items-center gap-2">
        <ArmFigure size={18} color={colors.muted} weight={2} />
        <Text className="font-label text-xs tracking-widest text-muted">YOUR COACH</Text>
      </View>
      <View
        accessible
        accessibilityLabel={label}
        className="mt-4 gap-6 rounded-3xl border border-line bg-surface p-6"
      >
        {card}
      </View>
      <Glimpse />
      <View className="pt-4">{action}</View>
    </View>
  );
}

const Headline = ({ text }: { text: string }) => (
  <Text
    maxFontSizeMultiplier={1.3}
    className="font-sans text-[28px] font-light leading-tight tracking-tight text-chalk"
  >
    {text}
  </Text>
);

export function NotEnough({ trained, onTrain }: { trained: number; onTrain: () => void }) {
  const colors = useColors();
  const line = notEnoughLine(trained);
  return (
    <EmptyCoach
      label={`${line}, ${trained} of ${MIN_TRAINED_DAYS} done`}
      card={
        <>
          <Headline text={line} />
          <View className="flex-row gap-1.5">
            {Array.from({ length: MIN_TRAINED_DAYS }, (_, i) => (
              <View
                key={i}
                style={[
                  styles.mark,
                  { backgroundColor: i < trained ? colors.accent : colors.line },
                ]}
              />
            ))}
          </View>
        </>
      }
      action={<PrimaryButton label="Train today" onPress={onTrain} />}
    />
  );
}

export function SignedOutCoach({ signedOut, signIn }: { signedOut: boolean; signIn: ReactNode }) {
  const line = signedOut ? 'Sign in again to see your progress' : 'Sign in to see your progress';
  const text =
    'Your coach looks back at each month: what got stronger, what slipped, and what to work on next.';
  return (
    <EmptyCoach
      label={`${line}. ${text}`}
      card={
        <>
          <Headline text={line} />
          <Text className="font-sans text-base leading-normal text-soft">{text}</Text>
        </>
      }
      action={signIn}
    />
  );
}
