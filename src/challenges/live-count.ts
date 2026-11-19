import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { replaySteps } from '@/exercises/replay';
import { takeOf, traceOf } from '@/storage/set-files';
import { decodeTrace, type TraceHeader } from '@/storage/trace-file';

export type LiveCount = {
  hold: boolean;
  at: readonly number[];
  value: readonly number[];
  litFrom: number;
};

export type SetGot = {
  exercise: ExerciseId;
  amount: number;
  goal?: number;
  met: boolean;
};

export type Counted = { t: number; reps: number; heldMs: number };

const HELD_SLACK = 1000;
const AROUND = 1000;

export function liveCount(
  frames: Iterable<Counted>,
  take: TraceHeader['takes'][number] | undefined,
  got: SetGot,
  hold: boolean,
): LiveCount | null {
  if (!take || take.videoAnchorMs === null) return null;
  const anchor = take.videoAnchorMs;
  const at: number[] = [];
  const value: number[] = [];
  let reps = 0;
  let held = 0;
  for (const frame of frames) {
    const seconds = (frame.t - anchor) / 1000;
    if (hold) {
      if (frame.t >= take.startMs - AROUND && frame.t <= take.endMs + AROUND) {
        at.push(seconds);
        value.push(Math.min(frame.heldMs, got.amount));
      }
    } else if (frame.reps > reps) {
      at.push(seconds);
      value.push(frame.reps);
    }
    reps = frame.reps;
    held = frame.heldMs;
  }
  const agrees = hold ? Math.abs(held - got.amount) <= HELD_SLACK : reps === got.amount;
  if (!agrees || (hold && at.length === 0)) return null;
  if (hold && Math.abs(value[value.length - 1] - got.amount) <= HELD_SLACK)
    value[value.length - 1] = got.amount;
  const end = value.at(-1) ?? 0;
  const goal = got.goal === undefined ? end : Math.min(end, hold ? got.goal * 1000 : got.goal);
  return { hold, at, value, litFrom: got.met ? goal : Infinity };
}

function* counted<K extends ExerciseId>(id: K, trace: ReturnType<typeof decodeTrace>) {
  for (const { frame, state } of replaySteps(EXERCISES[id], trace))
    yield { t: frame.t, reps: state.reps, heldMs: state.heldMs };
}

export async function loadLiveCount(uri: string, got: SetGot): Promise<LiveCount | null> {
  const which = takeOf(uri);
  const file = which && traceOf(which.setId);
  if (!which || !file) return null;
  const trace = decodeTrace(new Uint8Array(await file.arrayBuffer()));
  if (trace.header.exercise !== got.exercise) return null;
  const hold = EXERCISES[got.exercise].kind === 'hold';
  return liveCount(counted(got.exercise, trace), trace.header.takes[which.take], got, hold);
}

export function countAt({ hold, at, value }: LiveCount, seconds: number) {
  'worklet';
  if (at.length === 0) return 0;
  if (seconds < at[0]) return hold ? value[0] : 0;
  let low = 0;
  let high = at.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (at[middle] <= seconds) low = middle;
    else high = middle - 1;
  }
  if (!hold || low === at.length - 1) return value[low];
  const into = (seconds - at[low]) / (at[low + 1] - at[low]);
  return value[low] + (value[low + 1] - value[low]) * into;
}

const GLIDE = 0.4;

export function smoothAt(live: LiveCount, seconds: number) {
  'worklet';
  const now = countAt(live, seconds);
  if (live.hold) return now;
  const { at, value } = live;
  let i = at.length - 1;
  while (i >= 0 && at[i] > seconds) i--;
  if (i < 0) return now;
  const into = (seconds - at[i]) / GLIDE;
  if (into >= 1) return now;
  const before = i === 0 ? 0 : value[i - 1];
  const eased = 1 - (1 - into) * (1 - into) * (1 - into);
  return before + (value[i] - before) * eased;
}

export function countText(hold: boolean, value: number) {
  'worklet';
  if (!hold) return String(Math.floor(value));
  const tenths = Math.floor(value / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}.${tenths % 10}`;
}
