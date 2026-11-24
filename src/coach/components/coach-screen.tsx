import { useMachine } from '@xstate/react';
import { Text, View } from 'react-native';

import { CoachCard } from './coach-card';
import { problemText, Questions } from './questions';
import { ReportView } from './report-view';
import { coach, draftOf, startDraft, type Problem } from '@/coach/coach';
import { useEntryFor, useKeptReport } from '@/coach/coach-live';
import { PrimaryButton } from '@/components/primary-button';
import { saveFailed } from '@/components/save-failed';
import { Screen } from '@/components/screen';
import { TextButton } from '@/components/text-button';
import { useToday } from '@/components/today';
import { Waiting } from '@/components/waiting';

export const Opening = () => <Waiting exercise="plank" text="Opening your review" />;

export const Writing = () => (
  <Waiting exercise="squat" text="Reading your last 30 days. This can take a minute." />
);

export const Building = () => <Waiting exercise="lunge" text="Building your challenges." />;

export const Locked = () => (
  <Screen title="Coach">
    <CoachCard entry={{ kind: 'locked' }} />
  </Screen>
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
        </View>
      }
    >
      {onBack && (
        <View className="items-start">
          <TextButton label="Back to your review" start onPress={onBack} />
        </View>
      )}
    </Screen>
  );
}

export function CoachScreen({
  write,
  onStarted,
  onOpen,
  onChange,
}: {
  write: boolean;
  onStarted: (challengeId: string) => void;
  onOpen: (challengeId: string) => void;
  onChange: (suggestion: number) => void;
}) {
  const kept = useKeptReport();
  const today = useToday();
  const entryFor = useEntryFor();
  const [state, send] = useMachine(coach, { input: { write, entryFor } });
  const { answers, problem, left } = state.context;
  const said = problem && problemText(problem, left);

  if (state.matches('locked')) return <Locked />;
  if (state.matches({ open: 'waiting' }) || state.matches('failing'))
    return state.context.write ? <Writing /> : <Opening />;
  if (state.matches('writing') || state.matches('unwritten')) return <Writing />;
  if (state.matches('building') || state.matches('unbuilt')) return <Building />;
  if (state.matches('stuck'))
    return <Stuck problem={problem ?? 'failed'} onRetry={() => send({ type: 'retry' })} />;
  if (state.matches({ open: 'asking' }) && kept)
    return (
      <Questions
        answers={answers}
        problem={said}
        onAnswer={(next) => send({ type: 'answer', answers: next })}
        onBuild={() => send({ type: 'build' })}
        onBack={() => send({ type: 'back' })}
      />
    );
  if (state.matches({ open: 'shown' }) && kept) {
    const start = (suggestion: number) => {
      const draft = draftOf(kept.report, suggestion, today);
      const made = draft && startDraft(suggestion, draft);
      if (made) onStarted(made);
      else saveFailed();
    };
    return (
      <ReportView
        kept={kept}
        onStart={start}
        onOpen={onOpen}
        onChange={onChange}
        onAsk={() => send({ type: 'ask' })}
        onWrite={() => send({ type: 'write' })}
      />
    );
  }
  return (
    <Start
      problem={said}
      onWrite={() => send({ type: 'write' })}
      onBack={kept ? () => send({ type: 'back' }) : undefined}
    />
  );
}
