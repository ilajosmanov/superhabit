import type { LoggedSet } from '@/workout/plan/logged-set';
import type { FlatSteps } from '@/workout/plan/plan';
import type { StepResult } from '@/workout/plan/results';

type Played = Pick<
  StepResult,
  'id' | 'exercise' | 'round' | 'goal' | 'reps' | 'heldMs' | 'startedAt' | 'endedAt'
>;
export type Clip = { set: number; result: Played; takes: readonly string[] };
export type Spot = { clip: number; part: number };

export const reelOf = (results: readonly StepResult[]): Clip[] =>
  results.flatMap((result, set) =>
    result.takes.length ? [{ set, result, takes: result.takes }] : [],
  );

export const setIndex = (steps: FlatSteps, planStep: number) =>
  steps.slice(0, planStep).filter((s) => s.exercise !== 'rest').length;

export const dayReel = (
  steps: FlatSteps,
  sets: readonly LoggedSet[],
  videos: ReadonlyMap<string, readonly string[]>,
): Clip[] =>
  [...sets]
    .sort((a, b) => a.startedAt - b.startedAt)
    .flatMap((result) => {
      const takes = videos.get(result.id) ?? [];
      const step = steps[result.planStep];
      if (!takes.length || step?.exercise !== result.exercise) return [];
      const set = setIndex(steps, result.planStep);
      return [{ set, result: { ...result, round: step.round }, takes }];
    });

export const weight = ({ result }: Clip) => Math.max(1, result.endedAt - result.startedAt);

export function after(clips: readonly Clip[], { clip, part }: Spot): Spot {
  if (part + 1 < clips[clip].takes.length) return { clip, part: part + 1 };
  return { clip: (clip + 1) % clips.length, part: 0 };
}

export function pointAt(clips: readonly Clip[], x: number): Spot & { into: number } {
  let left = Math.min(1, Math.max(0, x)) * clips.reduce((sum, clip) => sum + weight(clip), 0);
  for (const [i, clip] of clips.entries()) {
    const width = weight(clip);
    if (left <= width || i === clips.length - 1) {
      const along = Math.min(1, left / width) * clip.takes.length;
      const part = Math.min(clip.takes.length - 1, Math.floor(along));
      return { clip: i, part, into: along - part };
    }
    left -= width;
  }
  throw new Error('a reel has at least one clip');
}
