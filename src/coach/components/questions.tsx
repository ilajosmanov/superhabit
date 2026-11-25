import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { ONE_GO } from '@/challenges/one-go';
import { FAILURE_TEXT } from '@/account/call';
import type { Problem } from '@/coach/coach';
import { GOALS, MINUTES, type Profile } from '@/coach/profile';
import { Chip, ChipRow } from '@/components/chip';
import { haptic } from '@/components/haptics';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';
import { Segments } from '@/components/segments';
import { TextButton } from '@/components/text-button';
import { EXERCISES } from '@/exercises/registry';
import { capitalise } from '@/lib/text';

const GOAL_WORDS: Record<(typeof GOALS)[number], string> = {
  stronger: 'Get stronger',
  endurance: 'Last longer',
  habit: 'Train more often',
};

const DAYS = [2, 3, 4, 5, 6, 7] as const;

export const SLOW_TEXT = 'This is taking longer than usual. The coach is still working on it.';

export function problemText(problem: Problem, left: number) {
  if (problem === 'unwritten') return "The coach couldn't write this one. Try again.";
  if (problem === 'tomorrow') return "That's five reviews today. Come back tomorrow.";
  if (problem === 'short')
    return `Train ${left} more ${left === 1 ? 'day' : 'days'} first, then the coach can look at your month.`;
  if (problem === 'unbuilt') return "The coach couldn't put these challenges together. Try again.";
  if (problem === 'tries')
    return "That's five tries for this review. Write a new review to ask again.";
  if (problem === 'lost') return "The coach can't find this review. Write a new one first.";
  return FAILURE_TEXT[problem];
}

function Question({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
      {children}
    </View>
  );
}

export function Questions({
  answers,
  problem,
  onAnswer,
  onBuild,
  onBack,
}: {
  answers: Profile;
  problem: string | null;
  onAnswer: (answers: Profile) => void;
  onBuild: () => void;
  onBack: () => void;
}) {
  const full = answers.avoid.length >= ONE_GO.length - 1;
  return (
    <Screen
      title="Your next month"
      intro="A few answers, so the challenges fit your weeks."
      footer={
        <View className="gap-3">
          {problem && (
            <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-chalk">
              {problem}
            </Text>
          )}
          <PrimaryButton label="Get my challenges" onPress={onBuild} />
          <View className="items-center">
            <TextButton label="Back to your review" onPress={onBack} />
          </View>
        </View>
      }
    >
      <Question label="WHAT YOU WANT">
        <ChipRow>
          {GOALS.map((goal) => (
            <Chip
              key={goal}
              label={GOAL_WORDS[goal]}
              selected={answers.goal === goal}
              onPress={() => {
                if (answers.goal === goal) return;
                haptic('select');
                onAnswer({ ...answers, goal });
              }}
            />
          ))}
        </ChipRow>
      </Question>
      <Question label="DAYS A WEEK">
        <Segments
          choices={DAYS}
          value={answers.daysAWeek}
          onChange={(daysAWeek) => onAnswer({ ...answers, daysAWeek })}
        />
      </Question>
      <Question label="MINUTES A WORKOUT">
        <Segments
          choices={MINUTES}
          value={answers.minutes}
          onChange={(minutes) => onAnswer({ ...answers, minutes })}
        />
      </Question>
      <Question label="LEAVE OUT">
        <ChipRow>
          {ONE_GO.map((exercise) => {
            const out = answers.avoid.includes(exercise);
            return (
              <Chip
                key={exercise}
                label={capitalise(EXERCISES[exercise].name)}
                selected={out}
                enabled={out || !full}
                onPress={() => {
                  haptic('select');
                  onAnswer({
                    ...answers,
                    avoid: out
                      ? answers.avoid.filter((other) => other !== exercise)
                      : [...answers.avoid, exercise],
                  });
                }}
              />
            );
          })}
        </ChipRow>
      </Question>
    </Screen>
  );
}
