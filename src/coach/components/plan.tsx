import { Pressable, StyleSheet, Text, View } from 'react-native';

import { shortDate } from './charts';
import type { Suggestion } from '@/coach/challenge';
import { FRESH_DAYS } from '@/coach/entry';
import { addLabel, picking, planNote } from '@/coach/plan-view';
import type { Report } from '@/coach/report';
import { SLOW_TEXT } from './questions';
import { useColors } from '@/components/colors';
import { FigureTile } from '@/components/figure-tile';
import { haptic } from '@/components/haptics';
import { Icon } from '@/components/icon';
import { ArmFigure } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { TextButton } from '@/components/text-button';
import { TonalButton } from '@/components/tonal-button';
import { Waiting } from '@/components/waiting';
import { addDays } from '@/lib/day';

const styles = StyleSheet.create({
  card: { gap: 14, borderRadius: 16, paddingVertical: 16, paddingLeft: 16, paddingRight: 20 },
  tiles: { flexDirection: 'row' },
  words: { flex: 1, gap: 4 },
  days: { alignItems: 'flex-end', gap: 4 },
  why: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, paddingTop: 14 },
  added: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tick: {
    width: 44,
    height: 44,
    marginVertical: -8,
    marginRight: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export type PlanActions = {
  onAdd: (picked: readonly number[]) => void;
  onOpen: (challengeId: string) => void;
  onChange: (suggestion: number) => void;
  onAsk: () => void;
  onChallenges: () => void;
  off: readonly number[];
  onFlip: (suggestion: number) => void;
};

const exercisesOf = ({ plan }: Suggestion) => [
  ...new Set(plan.steps.map(({ exercise }) => exercise)),
];

function Tick({ on, name, onFlip }: { on: boolean; name: string; onFlip: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`Add ${name}`}
      accessibilityState={{ checked: on }}
      onPress={() => {
        haptic('select');
        onFlip();
      }}
      style={styles.tick}
    >
      <View
        style={[
          styles.ring,
          { borderColor: on ? colors.accent : colors.edge },
          on && { backgroundColor: colors.accent },
        ]}
      >
        {on && <Icon name="check" size={18} color={colors.ink} />}
      </View>
    </Pressable>
  );
}

function PlanCard({
  suggestion,
  daysAWeek,
  added,
  on,
  onPress,
  onFlip,
}: {
  suggestion: Suggestion;
  daysAWeek: number;
  added: boolean;
  on: boolean | null;
  onPress?: () => void;
  onFlip: () => void;
}) {
  const colors = useColors();
  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, opacity: on === false ? 0.55 : 1 }]}
    >
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${suggestion.name}, ${suggestion.days} days, ${planNote(suggestion, daysAWeek).toLowerCase()}.${onPress ? ' See what a day asks for' : ''}`}
        disabled={!onPress}
        onPress={onPress}
        android_ripple={{ color: colors.line }}
        className="flex-row items-center gap-4 ios:active:opacity-70"
      >
        <View style={styles.tiles}>
          {exercisesOf(suggestion).map((exercise, i) => (
            <FigureTile key={exercise} exercise={exercise} behind={i > 0} />
          ))}
        </View>
        <View style={styles.words}>
          <Text className="font-sans text-lg leading-snug tracking-tight text-chalk">
            {suggestion.name}
          </Text>
          <Text className="font-label text-xs tracking-wide text-muted">
            {planNote(suggestion, daysAWeek)}
          </Text>
        </View>
        <View style={styles.days}>
          <Text
            maxFontSizeMultiplier={1}
            className="font-sans text-5xl font-extralight leading-none tracking-tighter text-chalk"
          >
            {suggestion.days}
          </Text>
          <Text className="font-label text-xs tracking-widest text-muted">DAYS</Text>
        </View>
      </Pressable>
      <View style={[styles.why, { borderTopColor: colors.line }]}>
        <Text className="flex-1 font-sans text-sm leading-snug text-soft">{suggestion.why}</Text>
        {added ? (
          <View style={styles.added}>
            <Icon name="check" size={18} color={colors.mark} />
            <Text className="font-label text-xs tracking-widest text-mark">ADDED</Text>
          </View>
        ) : (
          on !== null && <Tick on={on} name={suggestion.name} onFlip={onFlip} />
        )}
      </View>
    </View>
  );
}

function PlanLabel() {
  const colors = useColors();
  return (
    <View className="flex-row items-center gap-2">
      <ArmFigure size={18} color={colors.mark} weight={2} />
      <Text className="font-label text-xs tracking-widest text-mark">
        NEXT 30 DAYS · FROM YOUR COACH
      </Text>
    </View>
  );
}

export const buildingText = (slow: boolean) => (slow ? SLOW_TEXT : 'Building your challenges.');

export const Building = ({ slow }: { slow: boolean }) => (
  <Waiting exercise="lunge" text={buildingText(slow)} />
);

export function Plan({
  report,
  started,
  actions,
  building = false,
}: {
  report: Report;
  started: Readonly<Record<string, string>> | null;
  actions?: PlanActions;
  building?: boolean;
}) {
  const colors = useColors();
  const off = actions?.off ?? [];
  const { next, review } = report;
  const choosing = actions && started;
  const { open, picked, anyAdded } = picking(next?.suggestions.length ?? 0, started ?? {}, off);

  return (
    <View className="gap-5 border-t border-line pt-10">
      <View className="gap-3">
        <PlanLabel />
        <Text
          accessibilityRole="header"
          className="font-sans text-[40px] font-extralight leading-tight tracking-tighter text-chalk"
        >
          {review.focus}
        </Text>
      </View>
      {building ? null : next ? (
        <View className="gap-2.5">
          {next.suggestions.map((suggestion, i) => {
            const challengeId = started?.[i];
            return (
              <PlanCard
                key={i}
                suggestion={suggestion}
                daysAWeek={next.profile.daysAWeek}
                added={challengeId !== undefined}
                on={choosing ? !off.includes(i) : null}
                onPress={
                  choosing
                    ? () => (challengeId ? actions.onOpen(challengeId) : actions.onChange(i))
                    : undefined
                }
                onFlip={() => actions?.onFlip(i)}
              />
            );
          })}
        </View>
      ) : (
        actions && <PrimaryButton label="Plan my next 30 days" onPress={actions.onAsk} />
      )}
      {next && choosing && !building && (
        <View className="items-center gap-1 pt-1">
          {open.length > 0 && (
            <View className="self-stretch">
              <PrimaryButton
                label={addLabel(picked.length)}
                disabled={picked.length === 0}
                onPress={() => actions.onAdd(picked)}
              />
            </View>
          )}
          {anyAdded ? (
            <View className="self-stretch pt-2">
              <TonalButton label="Open Challenges" wide onPress={actions.onChallenges} />
            </View>
          ) : (
            <TextButton
              label="Ask for a different plan"
              icon="tune"
              color={colors.soft}
              onPress={actions.onAsk}
            />
          )}
        </View>
      )}
    </View>
  );
}

export function Written({ writtenOn, next = true }: { writtenOn: string; next?: boolean }) {
  return (
    <Text className="text-center font-label text-xs tracking-wider text-subtle">
      WRITTEN {shortDate(writtenOn)}
      {next ? ` · NEXT REVIEW ${shortDate(addDays(writtenOn, FRESH_DAYS))}` : ''}
    </Text>
  );
}
