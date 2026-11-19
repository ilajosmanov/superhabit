import { BODY_PARTS, type Joints, type Pose, type Side } from '@/exercises/body/geometry';
import { smooth, type Smooth } from '@/exercises/body/smooth';
import type { Measure } from '@/exercises/measures/measure';
import type { Position } from '@/exercises/positions/position';
import { fmtMs, type Counter, type Detector, type Progress, type Rep } from './progress';

export type CycleConfig<M, A, R extends Rep> = {
  signal(m: M): number;
  range?: readonly [number, number];
  up: number;
  down: number;
  shallow: number;
  start?(m: M): boolean;
  turn?(m: M): boolean;
  top?(m: M): boolean;
  rest?(m: M): string | null;
  fresh: A;
  add(a: A, m: M): A;
  clean?(a: A, m: M): boolean;
  tried?(a: A, m: M): boolean;
  report(
    a: A,
    m: M,
    r: {
      startMs: number | null;
      bottomMs: number | null;
      endMs: number;
      counted: boolean;
      depth: number;
      downMs: number | null;
      upMs: number | null;
    },
  ): R;
};
type Timing = { startAt?: number; bottomAt?: number };
export type CycleState<A, R extends Rep> = Progress & {
  lastRep: R | null;
  min: number;
  lastSeenAt?: number;
  filter?: Smooth;
  prev?: number;
  attempt: A & Timing;
  resting?: { cue: string | null; since: number };
};

const TRACKING_TIMEOUT_MS = 1000;
const REST_MS = 800;

function timing(a: Timing, nowMs: number) {
  const downMs =
    a.bottomAt !== undefined && a.startAt !== undefined ? a.bottomAt - a.startAt : null;
  const upMs = a.bottomAt !== undefined ? nowMs - a.bottomAt : null;
  return { startMs: a.startAt ?? null, bottomMs: a.bottomAt ?? null, endMs: nowMs, downMs, upMs };
}

export function engine<M, A, R extends Rep>(c: CycleConfig<M, A, R>): Counter<CycleState<A, R>, M> {
  const [lo, hi] = c.range ?? [0, 180];
  const mirror = (x: number) => (c.down > c.up ? lo + hi - x : x);
  const up = mirror(c.up);
  const down = mirror(c.down);
  const shallow = mirror(c.shallow);
  type State = CycleState<A, R>;
  const fresh = (at?: number): A & Timing => ({ ...c.fresh, startAt: at });
  const initial: State = {
    reps: 0,
    noReps: 0,
    heldMs: 0,
    phase: 'waiting',
    broken: false,
    min: hi,
    lastRep: null,
    attempt: fresh(),
  };

  function reset(s: State): State {
    return {
      ...s,
      phase: 'waiting',
      broken: false,
      min: hi,
      lastSeenAt: undefined,
      filter: undefined,
      prev: undefined,
      attempt: fresh(),
      resting: undefined,
      told: null,
    };
  }

  function expire(s: State, nowMs: number): State {
    if (
      s.lastSeenAt === undefined ||
      nowMs - s.lastSeenAt <= TRACKING_TIMEOUT_MS ||
      (s.phase === 'waiting' && !s.filter)
    )
      return s;
    return {
      ...s,
      phase: 'waiting',
      min: hi,
      filter: undefined,
      prev: undefined,
      resting: undefined,
      told: null,
    };
  }

  function rest(s: State, sample: M, nowMs: number): Pick<State, 'resting' | 'told'> {
    const cue = c.rest?.(sample) ?? null;
    const resting = s.resting?.cue === cue ? s.resting : { cue, since: nowMs };
    return { resting, told: nowMs - resting.since >= REST_MS ? cue : s.told };
  }

  function hold(s: State, value: number, nowMs: number) {
    if (!Number.isFinite(value) || value < lo || value > hi) return null;
    const filter = smooth(s.filter, mirror(value), nowMs / 1000);
    return {
      s: { ...s, filter, prev: filter.x, lastSeenAt: nowMs },
      low: Math.max(filter.x, s.prev ?? NaN),
      high: Math.min(filter.x, s.prev ?? NaN),
    };
  }

  function step(s: State, sample: M | null, nowMs: number): State {
    if (s.lastSeenAt !== undefined && nowMs <= s.lastSeenAt) return s;
    s = expire(s, nowMs);
    if (sample === null) return s;
    const held = hold(s, c.signal(sample), nowMs);
    if (!held) return s;
    const { low, high } = held;
    s = held.s;
    if (s.phase === 'waiting')
      return high >= up && (c.start?.(sample) ?? true)
        ? { ...s, phase: 'up', min: hi, attempt: fresh(nowMs) }
        : s;

    const attempt: A & Timing = {
      ...c.add(s.attempt, sample),
      startAt: s.attempt.startAt,
      bottomAt: low < s.min ? nowMs : s.attempt.bottomAt,
    };
    const min = Math.min(s.min, low);
    if (high >= up && (c.top?.(sample) ?? true)) {
      const done: State = { ...s, phase: 'up', min: hi, attempt: fresh(nowMs), resting: undefined };
      const turned = s.phase === 'down';
      if (turned || (min < shallow && (c.tried?.(attempt, sample) ?? true))) {
        const counted = turned && (c.clean?.(attempt, sample) ?? true);
        const lastRep = c.report(attempt, sample, {
          counted,
          depth: mirror(min),
          ...timing(attempt, nowMs),
        });
        const cue = c.rest?.(sample) ?? null;
        return {
          ...done,
          told: cue === null || (!counted && lastRep.cues[0] === cue) ? cue : s.told,
          reps: s.reps + Number(counted),
          noReps: s.noReps + Number(!counted),
          lastRep,
        };
      }
      return { ...s, min: hi, attempt: fresh(nowMs), ...rest(s, sample, nowMs) };
    }
    if (low <= down && (c.turn?.(sample) ?? true))
      return { ...s, phase: 'down', min, attempt, resting: undefined };
    return { ...s, min, attempt, resting: undefined };
  }

  return {
    kind: 'cycle',
    initial,
    step,
    reset,
    live: (s) => ({
      signal: s.filter ? mirror(s.filter.x) : null,
      lowest: s.phase === 'waiting' || s.min >= hi ? null : mirror(s.min),
    }),
  };
}

export type CycleOptions = {
  up: number;
  down: number;
  shallow: number;
  fastMs: number;
  short: string;
  also?: {
    measure: Measure;
    down: number;
    shallow: number;
    up?: number;
  };
};

export type CycleSample<P> = { at: P; value: number; joints: Joints; also: number };

type Attempt = { cue: string | null; also: number };

export type CycleReport = Rep & { depth: number; downMs: number | null; upMs: number | null };

export function cycle<P extends { side: Side }>(
  p: Position<P>,
  m: Measure,
  o: CycleOptions,
): Detector<CycleState<Attempt, CycleReport>, CycleSample<P>> {
  const placed = (s: CycleSample<P>) => p.setup(s.at) === null;
  const good = (s: CycleSample<P>) => placed(s) && p.form(s.at) === null;
  const flip = o.also && o.also.down > o.also.shallow ? -1 : 1;
  const past = (value: number, limit: 'down' | 'shallow') =>
    !o.also || value <= flip * o.also[limit];
  const home = (s: CycleSample<P>) => o.also?.up === undefined || s.also >= flip * o.also.up;
  const counter = engine<CycleSample<P>, Attempt, CycleReport>({
    signal: (s) => s.value,
    range: m.range,
    up: o.up,
    down: o.down,
    shallow: o.shallow,
    start: good,
    turn: (s) => p.form(s.at) === null && past(s.also, 'down'),
    tried: (a, s) => placed(s) && past(a.also, 'shallow'),
    top: home,
    clean: (a, s) => a.cue === null && placed(s),
    rest: (s) => p.setup(s.at) ?? p.form(s.at),
    fresh: { cue: null, also: Infinity },
    add: (a, s) => ({ cue: a.cue ?? p.form(s.at), also: Math.min(a.also, s.also) }),
    report: (a, s, r) => {
      const { counted, downMs, upMs } = r;
      const fast = downMs !== null && upMs !== null && downMs + upMs < o.fastMs;
      const cue = !counted && (p.setup(s.at) ?? a.cue ?? o.short);
      const cues = [cue, fast && 'Slow down'].filter((x): x is string => !!x);
      return { ...r, cues };
    },
  });
  const on = (pose: Pose, at: P, side: Side) => {
    const reading = m.read(pose, side);
    const also = o.also ? o.also.measure.read(pose, side) : { value: NaN };
    return reading && also ? { at, ...reading, also: flip * also.value } : null;
  };
  return {
    ...counter,
    measure: (pose) => {
      const at = p.read(pose);
      return at && (on(pose, at, at.side) ?? on(pose, at, at.side === 'left' ? 'right' : 'left'));
    },
    ready: p.ready,
    parts: BODY_PARTS.filter((part) =>
      [p.parts, m.parts, o.also?.measure.parts ?? []].some((parts) => parts.includes(part)),
    ),
    gauge: { down: o.down, up: o.up },
    stats: ({ lastRep: r }) =>
      r && `${Math.round(r.depth)}° · ${fmtMs(r.downMs)}↓ ${fmtMs(r.upMs)}↑`,
  };
}
