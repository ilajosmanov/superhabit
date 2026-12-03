import { useMachine } from '@xstate/react';
import { useNavigation } from 'expo-router';
import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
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
import { NotEnough } from './empty-coach';
import { Building, buildingText, Plan, Written, type PlanActions } from './plan';
import { problemText, Questions, SLOW_TEXT } from './questions';
import { askToNotify } from '@/challenges/notifications';
import { addPicked, coach, FIRST_ANSWERS, type Notice, type Problem } from '@/coach/coach';
import { useEntryFor, useFollowers, useKeptReport } from '@/coach/coach-live';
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
  onTrain: () => void;
  onPro: () => void;
  onReview: (id: string) => void;
};

const PERIODS = ['This month', 'All time'] as const;
type Period = (typeof PERIODS)[number];

const NOTICES: Record<Notice, string> = {
  review: 'Your review is ready.',
  next: 'Your challenges are ready.',
  newer: 'You have a newer review.',
};

export const Opening = ({ what = 'review' }: { what?: string }) => (
  <Waiting exercise="plank" text={`Opening your ${what}`} />
);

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

export function Paged({
  month,
  all,
  status,
  seen,
}: {
  month: ReactNode;
  all: (hidden: boolean) => ReactNode;
  status?: ReactNode;
  seen?: Ref<Period>;
}) {
  const [period, setPeriod] = useState<Period>('This month');
  const [opened, setOpened] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  useImperativeHandle(seen, () => period, [period]);
  return (
    <Screen
      scroll={scroll}
      header={
        <View className="gap-4">
          <Segments
            choices={PERIODS}
            value={period}
            onChange={(next) => {
              setPeriod(next);
              if (next === 'All time') setOpened(true);
              scroll.current?.scrollTo({ y: 0, animated: false });
            }}
          />
          {status}
        </View>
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
  building,
}: {
  report: Report;
  started: Kept['started'] | null;
  nav?: PlanActions;
  untrained?: Untrained;
  building?: boolean;
}) {
  return (
    <>
      <MonthTop month={report.month} sentence={report.review.summary} />
      <ShapeSection month={report.month} line={report.review.shape} untrained={untrained} />
      <ReviewExercises month={report.month} review={report.review} />
      <View className="gap-3">
        <Plan report={report} started={started} actions={nav} building={building} />
        <Written writtenOn={report.writtenOn} next={nav !== undefined} />
      </View>
    </>
  );
}

function MonthNumbers({ month, children }: { month: Month; children?: ReactNode }) {
  return (
    <>
      <MonthTop month={month} sentence={daysSentence(month.trainedDays, month.trainedDaysBefore)}>
        {children}
      </MonthTop>
      <ShapeSection month={month} />
      <AllExercises month={month} />
    </>
  );
}

export function FreeMonth({ month, onPro }: { month: Month; onPro: () => void }) {
  return (
    <>
      <MonthNumbers month={month}>
        <LockRow onPro={onPro} />
      </MonthNumbers>
      <LockedPlan onPro={onPro} />
    </>
  );
}

function Status({ exercise, text }: { exercise: 'squat' | 'lunge'; text: string }) {
  return (
    <View accessibilityLiveRegion="polite">
      <Waiting exercise={exercise} text={text} compact />
    </View>
  );
}

function ThisMonth({ month }: { month: Month | 'loading' | null }) {
  return month && month !== 'loading' && <MonthNumbers month={month} />;
}

function FreeCoach({ nav }: { nav: CoachNav }) {
  const [state, send] = useMachine(look, { input: { load: thisMonth } });
  const { look: shown, problem } = state.context;
  if (state.matches('stuck'))
    return <Stuck problem={problem ?? 'failed'} onRetry={() => send({ type: 'retry' })} />;
  if (shown?.kind === 'few') return <NotEnough trained={shown.trained} onTrain={nav.onTrain} />;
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
  const followers = useFollowers();
  const navigation = useNavigation();
  const seen = useRef<Period>(null);
  const history = useRef<() => void>(null);
  const [state, send] = useMachine(coach, {
    input: {
      write,
      entryFor,
      followers,
      ready: (notice) => {
        if (notice === 'review') history.current?.();
        if (notice === 'newer' || !navigation.isFocused() || seen.current === 'All time')
          snackbar?.(NOTICES[notice]);
      },
    },
  });
  const [unticked, setUnticked] = useState<Unticked | null>(null);
  const { answers, problem, left, slow } = state.context;
  const said = problem && problemText(problem, left);
  const asking = state.matches({ open: 'asking' });
  const building = state.matches('building') || state.matches('unbuilt');

  if (state.matches('locked')) return <FreeCoach nav={nav} />;
  const opening = state.matches({ open: 'waiting' }) || state.matches('failing');
  const writing =
    state.matches('writing') || state.matches('unwritten') || (opening && state.context.write);
  if (opening && !writing) return <Opening />;
  if (writing || (kept && (asking || building || state.matches({ open: 'shown' }))))
    return (
      <View className="flex-1">
        <View
          className="flex-1"
          importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={asking}
        >
          <Paged
            seen={seen}
            status={
              writing ? (
                <Status exercise="squat" text={slow ? SLOW_TEXT : 'Reading your last 30 days.'} />
              ) : (
                building && <Status exercise="lunge" text={buildingText(slow)} />
              )
            }
            month={
              kept && !writing ? (
                <ReviewMonth
                  report={kept.report}
                  started={kept.started}
                  building={building}
                  nav={{
                    ...nav,
                    off: untickedIn(unticked, kept.report),
                    onFlip: (i) => setUnticked((was) => flipIn(was, kept.report, i)),
                    onAsk: () => send({ type: 'ask' }),
                    onAdd: (picked) => {
                      askToNotify();
                      const { added, failed } = addPicked(kept.report, picked, today);
                      if (added > 0) snackbar?.(addedText(added));
                      if (failed) saveFailed();
                    },
                  }}
                />
              ) : (
                <ThisMonth month={state.context.month} />
              )
            }
            all={(hidden) => (
              <AllTime hidden={hidden} reload={history} onReview={nav.onReview} onPro={nav.onPro} />
            )}
          />
        </View>
        {asking && (
          <View style={StyleSheet.absoluteFill}>
            <Questions
              answers={answers ?? FIRST_ANSWERS}
              problem={said}
              onAnswer={(next) => send({ type: 'answer', answers: next })}
              onBuild={() => send({ type: 'build' })}
              onBack={() => send({ type: 'back' })}
            />
          </View>
        )}
      </View>
    );
  if (building) return <Building slow={slow} />;
  if (state.matches('stuck'))
    return <Stuck problem={problem ?? 'failed'} onRetry={() => send({ type: 'retry' })} />;
  const entry = entryFor(kept?.report ?? null);
  const trained =
    problem === 'short'
      ? MIN_TRAINED_DAYS - left
      : !problem && entry.kind === 'early'
        ? entry.trained
        : null;
  if (trained !== null) return <NotEnough trained={trained} onTrain={nav.onTrain} />;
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
