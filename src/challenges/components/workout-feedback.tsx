import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { t } from 'i18next';

import {
  countAnswers,
  pickAccuracy,
  REACTIONS,
  workoutFeedback,
  type Answer,
  type Reaction,
} from '@/challenges/workout-feedback';
import { Chip, ChipRow } from '@/components/chip';
import { useColors } from '@/components/colors';
import { FeedbackSheet } from '@/components/feedback-sheet';
import { IconButton } from '@/components/icon-button';
import { TrackedFigure, type Fit } from '@/components/illustrations';
import { haptic } from '@/components/haptics';

const FIT: Record<Reaction, Fit> = { Bad: 'lost', Okay: 'close', Good: 'on' };

export function WorkoutFeedback({
  initiallyOpen,
  reps,
  holds,
  details,
}: {
  initiallyOpen: boolean;
  reps: boolean;
  holds: boolean;
  details: Record<string, string>;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(initiallyOpen);
  const [reaction, setReaction] = useState<Reaction | null>(null);
  const [accuracy, setAccuracy] = useState<Answer[]>([]);
  const answers = countAnswers(reps, holds);
  return (
    <>
      <IconButton
        icon="chat_bubble"
        label={t('challenges:feedback.open')}
        fill={colors.surface}
        diameter={60}
        onPress={() => setOpen(true)}
      />
      <FeedbackSheet
        open={open}
        onClose={() => setOpen(false)}
        words={{
          kicker: t('challenges:feedback.kicker'),
          title: t('challenges:feedback.title'),
          placeholder: t('challenges:feedback.placeholder'),
        }}
        optional
        note={t('challenges:feedback.note')}
        draft={(comment) => workoutFeedback({ reaction, accuracy, comment, details })}
        onSent={() => {
          setReaction(null);
          setAccuracy([]);
        }}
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
                  accessibilityLabel={t('challenges:feedback.lookLabel', {
                    look: t(`challenges:feedback.looks.${choice}`),
                  })}
                  accessibilityState={{ checked: on }}
                  android_ripple={{ color: colors.line }}
                  onPress={() => {
                    if (!on) haptic('select');
                    setReaction(choice);
                  }}
                  className="h-34 items-center justify-between pt-4 pb-3.5 ios:active:opacity-70"
                >
                  <TrackedFigure fit={FIT[choice]} />
                  <Text
                    className="font-sans text-base font-medium tracking-tight"
                    style={{ color: on || reaction === null ? colors.chalk : colors.muted }}
                  >
                    {t(`challenges:feedback.looks.${choice}`)}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>

        {reaction && (
          <View className="gap-3">
            <Text className="font-label text-xs tracking-widest text-muted">
              {t('challenges:feedback.countRight')}
            </Text>
            <ChipRow>
              {answers.map((answer) => (
                <Chip
                  key={answer}
                  label={t(`challenges:feedback.answers.${answer}`)}
                  selected={accuracy.includes(answer)}
                  onPress={() => {
                    haptic('select');
                    setAccuracy(pickAccuracy(answers, accuracy, answer));
                  }}
                />
              ))}
            </ChipRow>
          </View>
        )}
      </FeedbackSheet>
    </>
  );
}
