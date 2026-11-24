import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { FULL, FULL_NEXT, REPORTS, REVIEW_ONLY } from './reports';
import { FIRST_ANSWERS, type NextProblem, type ReviewProblem } from '@/coach/coach';
import { CoachCard } from '@/coach/components/coach-card';
import { Building, Locked, Opening, Start, Stuck, Writing } from '@/coach/components/coach-screen';
import { problemText, Questions } from '@/coach/components/questions';
import { ReportView } from '@/coach/components/report-view';
import { Screen } from '@/components/screen';

const REVIEW_PROBLEMS: readonly ReviewProblem[] = [
  'unwritten',
  'short',
  'tomorrow',
  'offline',
  'failed',
  'signedOut',
];
const NEXT_PROBLEMS: readonly NextProblem[] = [
  'unbuilt',
  'tries',
  'lost',
  'offline',
  'failed',
  'signedOut',
];

const nothing = () => {};

export default function CoachPreview() {
  const { state = 'full' } = useLocalSearchParams<{ state?: string }>();
  const [page, named] = state.split('-');
  const report = Object.entries(REPORTS).find(([name]) => name === state)?.[1];
  const view = (kept: Parameters<typeof ReportView>[0]['kept']) => (
    <ReportView
      kept={kept}
      onStart={nothing}
      onOpen={nothing}
      onChange={nothing}
      onAsk={nothing}
      onWrite={nothing}
    />
  );

  if (report) return view({ report, started: {} });
  if (state === 'started') return view({ report: FULL, started: { 0: 'started' } });
  if (state === 'cards')
    return (
      <Screen label="COACH CARDS">
        <View className="gap-4">
          <CoachCard entry={{ kind: 'locked' }} />
          <CoachCard entry={{ kind: 'early', trained: 1, left: 2 }} />
          <CoachCard entry={{ kind: 'ready' }} />
          <CoachCard entry={{ kind: 'kept', focus: REVIEW_ONLY.review.focus }} />
        </View>
      </Screen>
    );
  if (state === 'locked') return <Locked />;
  if (state === 'opening') return <Opening />;
  if (state === 'writing') return <Writing />;
  if (state === 'building') return <Building />;
  const reviewProblem = REVIEW_PROBLEMS.find((one) => one === named);
  if (page === 'stuck' && reviewProblem) return <Stuck problem={reviewProblem} onRetry={nothing} />;
  if (page === 'start')
    return (
      <Start
        problem={reviewProblem ? problemText(reviewProblem, 2) : null}
        onWrite={nothing}
        onBack={reviewProblem ? nothing : undefined}
      />
    );
  const nextProblem = NEXT_PROBLEMS.find((one) => one === named);
  return (
    <Questions
      answers={page === 'answered' ? FULL_NEXT.profile : FIRST_ANSWERS}
      problem={nextProblem ? problemText(nextProblem, 0) : null}
      onAnswer={nothing}
      onBuild={nothing}
      onBack={nothing}
    />
  );
}
