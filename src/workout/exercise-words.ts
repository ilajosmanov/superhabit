import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { exerciseText } from '@/i18n/exercise-words';

export { exerciseCount, exerciseText } from '@/i18n/exercise-words';

export const exerciseName = (id: ExerciseId, lng?: string) => exerciseText(EXERCISES[id].name, lng);

export function exerciseWords(id: ExerciseId) {
  const { name, place, steps, hint, how, ready } = EXERCISES[id];
  return {
    name: exerciseText(name),
    place: exerciseText(place),
    steps: steps.map((step) => exerciseText(step)),
    hint: exerciseText(hint),
    how: how.map((line) => exerciseText(line)),
    ready: exerciseText(ready),
  };
}
