import { fromCallback } from 'xstate';

import { report } from '@/components/usage';
import { discardWorkout, logSet, saveWorkout, workoutStart, type LogTarget } from './store';
import type { StepResult } from '@/workout/plan/results';
import { warn } from '@/lib/log';

export type LogEvent = { type: 'set'; set: StepResult } | { type: 'done' } | { type: 'discard' };
export type LogInput = { workoutId: string; target: LogTarget; start: Date };

export const workoutLog = fromCallback<LogEvent, LogInput>(
  ({ input: { workoutId, target, start }, receive, sendBack }) => {
    const workout = workoutStart(workoutId, target, start);
    report({ name: 'workout_started', challenge: target.runId !== null });
    let unwritten: StepResult[] = [];
    let doneAsked = false;
    let counted = false;
    let discarded = false;
    const write = (change: () => void) => {
      try {
        change();
        return true;
      } catch (error) {
        warn('log', 'write failed', error);
        return false;
      }
    };
    const writeSets = () => {
      unwritten = unwritten.filter((set) => !write(() => logSet(workout, set)));
      return unwritten.length === 0;
    };
    receive((event) => {
      if (event.type === 'discard') {
        discarded = write(() => discardWorkout(workoutId, unwritten));
        if (discarded) unwritten = [];
        sendBack({ type: discarded ? 'logDiscarded' : 'logFailed' });
        return;
      }
      if (event.type === 'set') {
        counted ||= event.set.reps > 0 || event.set.heldMs > 0;
        unwritten = [...unwritten, event.set];
        if (!writeSets()) sendBack({ type: 'logFailed' });
        return;
      }
      if (event.type === 'done') {
        doneAsked = true;
        const saved = writeSets() && write(() => saveWorkout(workoutId));
        sendBack({ type: saved ? 'logSaved' : 'logFailed' });
      }
    });
    return () => {
      if (!doneAsked && !discarded && !counted) write(() => discardWorkout(workoutId, unwritten));
    };
  },
);
