import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { replaySteps } from '@/exercises/replay';
import { takeOf, traceOf } from '@/storage/set-files';
import { decodeTrace, type TraceHeader } from '@/storage/trace-file';

/**
 * A set's count over one take's video, for drawing it into the video as it plays: reps that step up as
 * each one counts, or the seconds held running like a stopwatch. `at` is the take's own time (s), with
 * `value` (reps, or ms held) from that moment; it may start before the take, when earlier takes counted.
 * `litFrom`: the value from which the count is lit, as the card lights it when the goal is met.
 */
export type LiveCount = {
  hold: boolean;
  at: readonly number[];
  value: readonly number[];
  litFrom: number;
};

/** What the set got as it was saved, which the replayed count must agree with. */
export type SetGot = {
  exercise: ExerciseId;
  /** Reps, or ms held. */
  amount: number;
  /** The set's target in reps or whole seconds; none for as many as you can. */
  goal?: number;
  /** The goal was reached, as the card shows it. */
  met: boolean;
};

/** One replayed frame: its time in the trace (ms) and the set's count after it. */
export type Counted = { t: number; reps: number; heldMs: number };

/** A replayed hold may end this far (ms) from the saved one: the trace keeps poses a little rounded. */
const HELD_SLACK = 1000;
/** Frames around the take kept for a hold (ms): its clock is drawn between them. */
const AROUND = 1000;

/**
 * The live count for take `take` of a set from its replayed frames, or null when it can't be told
 * truly: the take's video can't be lined up with the trace, or the replay doesn't end where the saved set
 * did (another counter version, or a restart the trace doesn't show). Reps keep the frames that counted
 * one; a hold keeps every frame of the take, drawn between them.
 */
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
        // The saved hold is the truth: a replay a little long stops there.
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
  // Lit at the goal, or for as many as you can at the end; a hold's replay can end a little short.
  const end = value.at(-1) ?? 0;
  const goal = got.goal === undefined ? end : Math.min(end, hold ? got.goal * 1000 : got.goal);
  return { hold, at, value, litFrom: got.met ? goal : Infinity };
}

/** Replays a set's trace through its exercise's counter. Generic K keeps the counter and its state together. */
function* counted<K extends ExerciseId>(id: K, trace: ReturnType<typeof decodeTrace>) {
  for (const { frame, state } of replaySteps(EXERCISES[id], trace))
    yield { t: frame.t, reps: state.reps, heldMs: state.heldMs };
}

/**
 * The live count for a take file of a set, from the set's trace on the phone; null when there is none
 * (not kept, too long to keep, or unreadable) or it can't be told truly (`liveCount`).
 */
export async function loadLiveCount(uri: string, got: SetGot): Promise<LiveCount | null> {
  const which = takeOf(uri);
  const file = which && traceOf(which.setId);
  if (!which || !file) return null;
  const trace = decodeTrace(new Uint8Array(await file.arrayBuffer()));
  if (trace.header.exercise !== got.exercise) return null;
  const hold = EXERCISES[got.exercise].kind === 'hold';
  return liveCount(counted(got.exercise, trace), trace.header.takes[which.take], got, hold);
}

/** The count at `seconds` into the take: reps step up, a hold's clock runs between frames. */
export function countAt({ hold, at, value }: LiveCount, seconds: number) {
  'worklet';
  if (at.length === 0) return 0;
  if (seconds < at[0]) return hold ? value[0] : 0;
  // The last point at or before `seconds`.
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

/** How long (s) the bar takes to glide to a new rep. */
const GLIDE = 0.4;

/**
 * The count for the progress bar at `seconds`: as `countAt`, but each new rep is reached over a short
 * glide, easing out, instead of at once.
 */
export function smoothAt(live: LiveCount, seconds: number) {
  'worklet';
  const now = countAt(live, seconds);
  if (live.hold) return now;
  const { at, value } = live;
  // The rep reached last, and how far into its glide this is.
  let i = at.length - 1;
  while (i >= 0 && at[i] > seconds) i--;
  if (i < 0) return now;
  const into = (seconds - at[i]) / GLIDE;
  if (into >= 1) return now;
  const before = i === 0 ? 0 : value[i - 1];
  const eased = 1 - (1 - into) * (1 - into) * (1 - into);
  return before + (value[i] - before) * eased;
}

/** The count as drawn: reps as a number, a hold as a stopwatch to tenths ("0:23.4"). */
export function countText(hold: boolean, value: number) {
  'worklet';
  if (!hold) return String(Math.floor(value));
  const tenths = Math.floor(value / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}.${tenths % 10}`;
}
