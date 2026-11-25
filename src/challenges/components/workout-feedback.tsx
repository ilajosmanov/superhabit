import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useLibrary } from '@/challenges/library-live';
import { REACTIONS, workoutFeedback, type Reaction } from '@/challenges/workout-feedback';
import { useColors } from '@/components/colors';
import { FeedbackSheet } from '@/components/feedback-sheet';
import { IconButton } from '@/components/icon-button';
import { TrackedFigure, type Fit } from '@/components/illustrations';
import { haptic } from '@/components/haptics';
import { saveFailed } from '@/components/save-failed';
import { Segments } from '@/components/segments';
import { EFFORTS, type Effort } from '@/workout/effort';
import { saveEffort } from '@/workout/store';

const LOOKS: Record<Reaction, { label: string; fit: Fit }> = {
  Bad: { label: 'Lost me', fit: 'lost' },
  Okay: { label: 'Mostly', fit: 'close' },
  Good: { label: 'Spot on', fit: 'on' },
};

const EFFORT_LABELS: Record<Effort, string> = {
  easy: 'Too easy',
  okay: 'Okay',
  hard: 'Too hard',
};

const WORDS = {
  kicker: 'QUICK CHECK-IN',
  title: 'How well did the camera see you?',
  placeholder: 'What happened? What could be better?',
};

export function WorkoutFeedback({
  initiallyOpen,
  workoutId,
  details,
}: {
  initiallyOpen: boolean;
  workoutId: string;
  details: Record<string, string>;
}) {
  const colors = useColors();
  const workout = useLibrary().workouts.find(({ id }) => id === workoutId);
  const [open, setOpen] = useState(initiallyOpen);
  const [reaction, setReaction] = useState<Reaction | null>(null);
  return (
    <>
      <IconButton
        icon="chat_bubble"
        label="Share workout feedback"
        fill={colors.surface}
        diameter={60}
        onPress={() => setOpen(true)}
      />
      <FeedbackSheet
        open={open}
        onClose={() => setOpen(false)}
        words={WORDS}
        optional
        note="The challenge, its exercises, your app version and phone model go with it."
        draft={(comment) => workoutFeedback({ reaction, comment, details })}
        onSent={() => setReaction(null)}
      >
        <View accessibilityRole="radiogroup" className="flex-row gap-2">
          {REACTIONS.map((choice) => {
            const on = reaction === choice;
            return (
              <View
                key={choice}
                className="flex-1 overflow-hidden rounded-2xl bg-ground"
                style={{ borderWidth: 1.5, borderColor: on ? colors.mark : 'transparent' }}
              >
                <Pressable
                  accessibilityRole="radio"
                  accessibilityLabel={`${LOOKS[choice].label}: how well it tracked you`}
                  accessibilityState={{ checked: on }}
                  android_ripple={{ color: colors.line }}
                  onPress={() => {
                    if (!on) haptic('select');
                    setReaction(choice);
                  }}
                  className="h-34 items-center justify-between pt-4 pb-3.5 ios:active:opacity-70"
                >
                  <TrackedFigure fit={LOOKS[choice].fit} />
                  <Text
                    className="font-sans text-base font-medium tracking-tight"
                    style={{ color: on || reaction === null ? colors.chalk : colors.muted }}
                  >
                    {LOOKS[choice].label}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>

        {workout && (
          <View className="gap-3">
            <Text className="font-label text-xs tracking-widest text-muted">HOW HARD WAS IT?</Text>
            <Segments
              choices={EFFORTS}
              value={workout.effort}
              label={(effort) => EFFORT_LABELS[effort]}
              onChange={(effort) => {
                if (!saveEffort(workoutId, effort)) saveFailed();
              }}
            />
          </View>
        )}
      </FeedbackSheet>
    </>
  );
}
