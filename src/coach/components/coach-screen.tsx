import { useMachine } from '@xstate/react';
import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { AllTime, AllTimeLocked } from './all-time';
import {
  AllExercises,
  LockedPlan,
  LockRow,
  MonthTop,
  ReviewExercises,
  ShapeSection,
} from './month';
import { NotEnough } from './not-enough';
import { Plan, Written, type PlanActions } from './plan';
import { problemText, Questions } from './questions';
import { addPicked, coach, FIRST_ANSWERS, type Problem } from '@/coach/coach';
import { useEntryFor, useKeptReport } from '@/coach/coach-live';
import { look, pastReview, thisMonth } from '@/coach/look';
import { MIN_TRAINED_DAYS, type Month } from '@/coach/month';
import { daysSentence } from '@/coach/month-view';
import { addedText, flipIn, untickedIn, type Unticked } from '@/coach/plan-view';
import type { Report } from '@/coach/report';
import type { Untrained } from '@/coach/shape';
import type { Kept } from '@/coach/store';
import { PrimaryButton } from '@/components/primary-button';
import { saveFailed } from '@/components/save-failed';
import { Screen } from '@/components/screen';
import { Segments } from '@/components/segments';
import { useSnackbar } from '@/components/snackbar';
import { TextButton } from '@/components/text-button';
import { useToday } from '@/components/today';
import { Waiting } from '@/components/waiting';

export type CoachNav = {
  onOpen: (challengeId: string) => void;
  onChange: (suggestion: number) => void;
  onChallenges: () => void;
  onPro: () => void;
  onReview: (id: string) => void;
};

const PERIODS = ['This month', 'All time'] as const;
type Period = (typeof PERIODS)[number];

export const Opening = ({ what = 'review' }: { what?: string }) => (
  <Waiting exercise="plank" text={`Opening your ${what}`} />
);

export const Writing = () => (
  <Waiting exercise="squat" text="Reading your last 30 days. This can take a minute." />
);

export const Building = () => <Waiting exercise="lunge" text="Building your challenges." />;

export function Stuck({ problem, onRetry }: { problem: Problem; onRetry: () => void }) {
  return (
    <Screen title="Coach">
      <View className="items-start gap-2">
        <Text className="font-sans text-base text-soft">{problemText(problem, 0)}</Text>
        <TextButton label="Try again" icon="refresh" onPress={onRetry} />
      </View>
    </Screen>
  );
}

export const Gone = () => (
  <Screen title="Coach">
    <Text className="font-sans text-base text-soft">This review is no longer there.</Text>
  </Screen>
);

export function Start({
  problem,
  onWrite,
  onBack,
}: {
  problem: string | null;
  onWrite: () => void;
  onBack?: () => void;
}) {
  return (
    <Screen
      title="Your month"
      intro="The coach looks back at your last 30 days: what got stronger, what slipped, and what to work on next."
      footer={
        <View className="gap-3">
          {problem && (
            <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-chalk">
              {problem}
            </Text>
          )}
          <PrimaryButton label="Write my review" onPress={onWrite} />
          {onBack && (
            <View className="items-center">
              <TextButton label="Back to your review" onPress={onBack} />
            </View>
          )}
        </View>
      }
    />
  );
}

export function Paged({ month, all }: { month: ReactNode; all: (hidden: boolean) => ReactNode }) {
  const [period, setPeriod] = useState<Period>('This month');
  const [opened, setOpened] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  return (
    <Screen
      scroll={scroll}
      header={
        <Segments
          choices={PERIODS}
          value={period}
          onChange={(next) => {
            setPeriod(next);
            if (next === 'All time') setOpened(true);
            scroll.current?.scrollTo({ y: 0, animated: false });
          }}
        />
      }
    >
      {period === 'This month' && <View className="gap-12">{month}</View>}
      {opened && all(period !== 'All time')}
    </Screen>
  );
}

export function ReviewMonth({
  report,
  started,
  nav,
  untrained,
}: {
  report: Report;
  started: Kept['started'] | null;
  nav?: PlanActions;
  untrained?: Untrained;
}) {
  return (
    <>
      <MonthTop month={report.month} sentence={report.review.summary} />
      <ShapeSection month={report.month} line={report.review.shape} untrained={untrained} />
      <ReviewExercises month={report.month} review={report.review} />
      <View className="gap-3">
        <Plan report={report} started={started} actions={nav} />
        <Written writtenOn={report.writtenOn} next={nav !== undefined} />
      </View>
    </>
  );
}

export function FreeMonth({ month, onPro }: { month: Month; onPro: () => void }) {
  return (
    <>
      <MonthTop month={month} sentence={daysSentence(month.trainedDays, month.trainedDaysBefore)}>
        <LockRow onPro={onPro} />
      </MonthTop>
      <ShapeSection month={month} />
      <AllExercises month={month} />
      <LockedPlan onPro={onPro} />
    </>
  );
}

function FreeCoach({ nav }: { nav: CoachNav }) {
  const [state, send] = useMachine(look, { input: { load: thisMonth } });
  const { look: shown, problem } = state.context;
  if (state.matches('stuck'))
    return <Stuck problem={problem ?? 'failed'} onRetry={() => send({ type: 'retry' })} />;
  if (shown?.kind === 'few') return <NotEnough trained={shown.trained} onPick={nav.onChallenges} />;
  if (shown?.kind === 'month')
    return (
      <Paged
        month={<FreeMonth month={shown.month} onPro={nav.onPro} />}
        all={(hidden) => !hidden && <AllTimeLocked onPro={nav.onPro} />}
      />
    );
  if (shown) return <Stuck problem="failed" onRetry={() => send({ type: 'retry' })} />;
  return <Opening what="month" />;
}

export function PastReview({ id, nav }: { id: string; nav: CoachNav }) {
  const [state, send] = useMachine(look, { input: { load: pastReview(id) } });
  const { look: shown, problem } = state.context;
  if (state.matches('stuck'))
    return <Stuck problem={problem ?? 'failed'} onRetry={() => send({ type: 'retry' })} />;
  if (shown?.kind === 'report')
    return (
      <Screen>
        <View className="gap-12 pt-2">
          <ReviewMonth report={shown.report} started={null} />
        </View>
      </Screen>
    );
  if (shown?.kind === 'missing') return <Gone />;
  if (shown?.kind === 'locked')
    return (
      <Screen>
        <AllTimeLocked onPro={nav.onPro} />
      </Screen>
    );
  if (shown) return <Stuck problem="failed" onRetry={() => send({ type: 'retry' })} />;
  return <Opening />;
}

function ProCoach({ write, nav }: { write: boolean; nav: CoachNav }) {
  const kept = useKeptReport();
  const today = useToday();
  const snackbar = useSnackbar();
  const entryFor = useEntryFor();
  const [state, send] = useMachine(coach, { input: { write, entryFor } });
  const [unticked, setUnticked] = useState<Unticked | null>(null);
  const { answers, problem, left } = state.context;
  const said = problem && problemText(problem, left);
  const asking = state.matches({ open: 'asking' });
  const building = state.matches('building') || state.matches('unbuilt');
  const covered = asking || building;

  if (state.matches('locked')) return <FreeCoach nav={nav} />;
  if (state.matches({ open: 'waiting' }) || state.matches('failing'))
    return state.context.write ? <Writing /> : <Opening />;
  if (state.matches('writing') || state.matches('unwritten')) return <Writing />;
  if (kept && (asking || building || state.matches({ open: 'shown' })))
    return (
      <View className="flex-1">
        <View
          className="flex-1"
          importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={covered}
        >
          <Paged
            month={
              <ReviewMonth
                report={kept.report}
                started={kept.started}
                nav={{
                  ...nav,
                  off: untickedIn(unticked, kept.report),
                  onFlip: (i) => setUnticked((was) => flipIn(was, kept.report, i)),
                  onAsk: () => send({ type: 'ask' }),
                  onAdd: (picked) => {
                    const { added, failed } = addPicked(kept.report, picked, today);
                    if (added > 0) snackbar?.(addedText(added));
                    if (failed) saveFailed();
                  },
                }}
              />
            }
            all={(hidden) => <AllTime hidden={hidden} onReview={nav.onReview} onPro={nav.onPro} />}
          />
        </View>
        {covered && (
          <View style={StyleSheet.absoluteFill}>
            {asking ? (
              <Questions
                answers={answers ?? FIRST_ANSWERS}
                problem={said}
                onAnswer={(next) => send({ type: 'answer', answers: next })}
                onBuild={() => send({ type: 'build' })}
                onBack={() => send({ type: 'back' })}
              />
            ) : (
              <Building />
            )}
          </View>
        )}
      </View>
    );
  if (building) return <Building />;
  if (state.matches('stuck'))
    return <Stuck problem={problem ?? 'failed'} onRetry={() => send({ type: 'retry' })} />;
  const entry = entryFor(kept?.report ?? null);
  const trained =
    problem === 'short'
      ? MIN_TRAINED_DAYS - left
      : !problem && entry.kind === 'early'
        ? entry.trained
        : null;
  if (trained !== null) return <NotEnough trained={trained} onPick={nav.onChallenges} />;
  return (
    <Start
      problem={said}
      onWrite={() => send({ type: 'write' })}
      onBack={kept ? () => send({ type: 'back' }) : undefined}
    />
  );
}

export function CoachScreen({
  paid,
  write,
  nav,
}: {
  paid: boolean;
  write: boolean;
  nav: CoachNav;
}) {
  return paid ? <ProCoach write={write} nav={nav} /> : <FreeCoach nav={nav} />;
}
