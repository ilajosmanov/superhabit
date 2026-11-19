import { burpee } from './burpee';
import type { Exercise } from './exercise';
import { gluteBridge } from './glute-bridge';
import { jumpingJack } from './jumping-jack';
import { legRaise } from './leg-raise';
import { lunge } from './lunge';
import { plank } from './plank';
import { pushup } from './pushup';
import { sidePlank } from './side-plank';
import { situp } from './situp';
import { sideSquat, squat } from './squat';
import { wallSit } from './wall-sit';

export type { BodyPart, Pose } from '@/exercises/body/geometry';
export type { Phase, Progress } from '@/exercises/kinds/progress';
export type { Placement } from './exercise';
export { credible, outOfFrame } from '@/exercises/body/geometry';
export { orientation } from './exercise';

const LIST = {
  squat,
  pushup,
  plank,
  situp,
  'glute-bridge': gluteBridge,
  'jumping-jack': jumpingJack,
  lunge,
  'side-squat': sideSquat,
  'wall-sit': wallSit,
  'side-plank': sidePlank,
  'leg-raise': legRaise,
  burpee,
};
type List = typeof LIST;
export type ExerciseId = keyof List;
export const COUNTER_VERSIONS = {
  squat: '1.1.0',
  pushup: '1.1.0',
  plank: '1.1.0',
  situp: '1.0.0',
  'glute-bridge': '1.1.0',
  'jumping-jack': '1.1.0',
  lunge: '1.0.0',
  'side-squat': '1.1.0',
  'wall-sit': '1.0.0',
  'side-plank': '1.0.0',
  'leg-raise': '1.0.0',
  burpee: '1.1.0',
} satisfies Record<ExerciseId, `${number}.${number}.${number}`>;

export type Counters = { [K in ExerciseId]: List[K]['initial'] };
export type Samples = { [K in ExerciseId]: NonNullable<ReturnType<List[K]['measure']>> };

export const EXERCISES: { [K in ExerciseId]: Exercise<Counters[K], Samples[K]> } = LIST;

export const isExerciseId = (id: unknown): id is ExerciseId =>
  typeof id === 'string' && Object.hasOwn(EXERCISES, id);

export const initialCounters: Counters = {
  squat: squat.initial,
  pushup: pushup.initial,
  plank: plank.initial,
  situp: situp.initial,
  'glute-bridge': gluteBridge.initial,
  'jumping-jack': jumpingJack.initial,
  lunge: lunge.initial,
  'side-squat': sideSquat.initial,
  'wall-sit': wallSit.initial,
  'side-plank': sidePlank.initial,
  'leg-raise': legRaise.initial,
  burpee: burpee.initial,
};
