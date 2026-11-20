import { Text, View } from 'react-native';

import { planView, trackedSets } from '@/challenges/plan-view';
import { HowItCounts } from './how-it-counts';
import { SessionPlan } from './session-plan';
import { SchedulePreview } from './schedule-preview';
import type { Challenge } from '@/workout/plan/plan';
import { Later } from '@/components/later';

export function ChallengePreview({ challenge }: { challenge: Challenge }) {
  const session = planView(challenge);
  const { tracking } = trackedSets(challenge);
  return (
    <>
      <View className="gap-6">
        <SchedulePreview challenge={challenge} />
        <SessionPlan plan={session} days={challenge.days} scheduled={!!challenge.schedule} />
        <Text className="font-sans text-sm text-muted">{tracking}</Text>
      </View>

      <Later>
        <HowItCounts exercises={session.exercises} />
      </Later>
    </>
  );
}
