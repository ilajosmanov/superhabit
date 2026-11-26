import { createPoseLandmarker, type PoseDetection, type PoseLandmarker } from 'reprepgo-pose';
import { uuid } from 'expo';
import {
  assign,
  cancel,
  enqueueActions,
  fromCallback,
  raise,
  sendTo,
  setup,
  stopChild,
} from 'xstate';

import {
  countFrame,
  current,
  expireCounter,
  lastExercise,
  samePlacement,
  started,
  stepDetails,
  type Counting,
  type Live,
} from './counting';
import { completedSetPhrase } from '@/workout/voice/phrase';
import { speech } from '@/workout/voice/speech';
import { recorder, type RecorderEvent } from '@/workout/capture/recorder';
import { keepAwake } from './keep-awake';
import { orientationLock } from './orientation-lock';
import { NONE } from './framing';

import { credible, EXERCISES, initialCounters, orientation } from '@/exercises/registry';

import { finishSet, type StepResult } from '@/workout/plan/results';
import { camcorder, type VideoOutput } from '@/workout/capture/camcorder';
import { roomToFilm } from '@/storage/set-files';
import { appAway, type AwayEvent } from './app-away';
import { workoutLog } from '@/workout/log';
import { pauseReplay, resumeReplay } from '@/components/usage';
import type { LogTarget } from '@/workout/store';
import { done, expand, sessionOn, type Challenge } from '@/workout/plan/plan';
import { fail } from '@/lib/log';

type Events =
  | { type: 'ready'; landmarker: PoseLandmarker }
  | { type: 'pose'; result: PoseDetection }
  | { type: 'next' }
  | { type: 'pause' }
  | AwayEvent
  | { type: 'resume' }
  | { type: 'restart' }
  | { type: 'end' }
  | { type: 'toggleVoice' }
  | { type: 'toggleSkeleton' }
  | { type: 'flipCamera' }
  | { type: 'cameraReady' }
  | { type: 'videoLost' }
  | { type: 'cameraFailed' }
  | { type: 'trackingFailed' }
  | { type: 'save'; onLeave?: () => void }
  | { type: 'discard'; onLeave?: () => void }
  | { type: 'logSaved' }
  | { type: 'logDiscarded' }
  | { type: 'logFailed' }
  | { type: 'tick' }
  | { type: 'idleEnded' }
  | { type: 'say'; text: string }
  | { type: 'rolling'; setId: string; uri: string }
  | { type: 'taken'; uri: string; ok: boolean }
  | { type: 'wrapped' }
  | { type: 'flashOff' }
  | { type: 'captionOff' };

type OnPose = (result: PoseDetection, live: Live, drawSkeleton: boolean) => void;
type Input = {
  challenge: Challenge;
  day: number;
  workoutId: string;
  target: LogTarget;
  start: Date;
  onPose?: OnPose;
  video?: VideoOutput;
  onFailure?: () => void;
};

type Context = Counting & {
  landmarker: PoseLandmarker | null;
  onPose?: OnPose;
  video?: VideoOutput;
  details: ReturnType<typeof stepDetails>;
  counted: boolean;
  onLeave?: () => void;
  onFailure?: () => void;
  videoLost: boolean;
  lowSpace: boolean;
  stepS: number;
  stepStartedAt: number | null;
  workoutId: string;
  target: LogTarget;
  start: Date;
  setId: string;
  countdown: number;
  reachedEnd: boolean;
  elapsedS: number;
  trackingS: number;
  feedbackEligible: boolean;
  muted: boolean;
  skeleton: boolean;
  // shortcut: not persisted, every run starts on the front camera; store it if people keep flipping.
  camera: 'front' | 'back';
  flipPending: boolean;
  caption: string | null;
  flash: 'rep' | 'noRep' | null;
  takes: readonly string[];
  results: readonly StepResult[];
  take: string | null;
  away: boolean;
  broken: 'camera' | 'tracking' | null;
  cameraTry: number;
};

const IDLE_MS = 10 * 60 * 1000;
const CAPTION_MS = 3000;
const REP_FLASH_MS = 600;
const NO_REP_FLASH_MS = 1000;
export const COUNTDOWN_S = 3;
const NOT_LIVE: Live = { angle: null, lowest: null, joints: null };

const freshSet = () =>
  ({
    setId: uuid.v4(),
    ...initialCounters,
    attempts: [],
    takes: [],
    missing: NONE,
    candidate: null,
    framed: false,
    stepStartedAt: null,
  }) satisfies Partial<Context>;

const landmarker = fromCallback<Events>(({ sendBack }) => {
  const instance = createPoseLandmarker();
  instance.onResult = (result) =>
    sendBack({
      type: 'pose',
      result: credible(result)
        ? result
        : { ...result, landmarks: [], worldLandmarks: [], cameraLandmarks: [] },
    });
  instance.onFailed = (message) => {
    fail('pose', 'the detector could not start', message);
    sendBack({ type: 'trackingFailed' });
  };
  sendBack({ type: 'ready', landmarker: instance });
  return () => instance.close();
});

const ticker = fromCallback(({ sendBack }) => {
  const id = setInterval(() => sendBack({ type: 'tick' }), 1000);
  return () => clearInterval(id);
});

const noReplay = fromCallback(() => {
  pauseReplay();
  return resumeReplay;
});

type Actors = {
  awake: typeof keepAwake;
  noReplay: typeof noReplay;
  landmarker: typeof landmarker;
  speech: typeof speech;
  orientation: typeof orientationLock;
  ticker: typeof ticker;
  camcorder: typeof camcorder;
  recorder: typeof recorder;
  log: typeof workoutLog;
  away: typeof appAway;
};

const isLast = (c: Context) => c.step === c.steps.length - 1;
const nextIsRest = (c: Context) => c.steps[c.step + 1]?.exercise === 'rest';

const lockFor = (c: Context) => orientation(EXERCISES[lastExercise(c).exercise].placement);

const flip = (c: Context) => (c.camera === 'front' ? 'back' : 'front');

function saveTrace(c: Context): RecorderEvent {
  const { exercise } = lastExercise(c);
  const { reps, heldMs } = c[exercise];
  return {
    type: 'save',
    counted: EXERCISES[exercise].kind === 'hold' ? { heldMs } : { reps },
  };
}

function traceStage(c: Context, kind: 'countdown' | 'waiting' | 'paused'): RecorderEvent {
  return {
    type: 'stage',
    kind,
    setId: c.setId,
    exercise: lastExercise(c).exercise,
    camera: c.camera,
  };
}

const without = (takes: readonly string[], uri: string) => takes.filter((take) => take !== uri);

const session = setup<
  Context,
  Events,
  Actors,
  {},
  {
    elapse: undefined;
    nextStep: undefined;
    countFrame: undefined;
    saveSet: undefined;
    flipSet: undefined;
    suspendedFrame: undefined;
    waitIdle: undefined;
    failed: undefined;
  },
  {
    isLast: undefined;
    nextIsRest: undefined;
    samePlacement: undefined;
    restIsTimed: undefined;
    unavailable: undefined;
    waiting: undefined;
  },
  'rest' | 'idle',
  string,
  Input
>({
  actors: {
    awake: keepAwake,
    noReplay,
    landmarker,
    speech,
    orientation: orientationLock,
    ticker,
    camcorder,
    recorder,
    log: workoutLog,
    away: appAway,
  },
  actions: {
    elapse: assign({
      elapsedS: ({ context }) => context.elapsedS + 1,
      stepS: ({ context }) => context.stepS + 1,
    }),
    failed: ({ context }) => context.onFailure?.(),
    waitIdle: enqueueActions(({ context, enqueue }) => {
      enqueue.cancel('idle');
      if (!context.away) enqueue.raise({ type: 'idleEnded' }, { id: 'idle', delay: 'idle' });
    }),
    suspendedFrame: enqueueActions(({ context, event, enqueue }) => {
      if (event.type !== 'pose') return;
      const { phase } = context[lastExercise(context).exercise];
      enqueue.sendTo('recorder', {
        type: 'frame',
        result: event.result,
        phase,
        waiting: phase === 'waiting' ? 'counter suspended' : null,
      });
      context.onPose?.(event.result, NOT_LIVE, context.skeleton);
    }),
    nextStep: assign(({ context }) => ({
      ...(nextIsRest(context) ? {} : freshSet()),
      step: context.step + 1,
      stepS: 0,
    })),
    countFrame: enqueueActions(({ context: c, event, enqueue }) => {
      if (event.type !== 'pose') return;
      const { result } = event;
      const { update, live, flash, say, phase, waiting } = countFrame(c, result);
      enqueue.sendTo('recorder', { type: 'frame', result, phase, waiting });
      enqueue.sendTo('camcorder', { type: 'frame', timestampMs: result.timestampMs });
      c.onPose?.(result, live, c.skeleton);
      enqueue.assign({
        ...update,
        feedbackEligible: c.feedbackEligible || started({ ...c, ...update }),
      });
      if (flash) {
        enqueue.assign({ flash });
        enqueue.cancel('flash');
        const delay = flash === 'rep' ? REP_FLASH_MS : NO_REP_FLASH_MS;
        enqueue.raise({ type: 'flashOff' }, { id: 'flash', delay });
      }
      for (const text of say) enqueue.raise({ type: 'say', text });
    }),
    saveSet: enqueueActions(({ context, enqueue }) => {
      enqueue.sendTo('camcorder', { type: 'logged', setId: context.setId });
      enqueue.sendTo('recorder', saveTrace(context));
      const set = finishSet(context, {
        ...lastExercise(context),
        id: context.setId,
        workoutId: context.workoutId,
        planStep: context.step,
        startedAt: context.stepStartedAt ?? Date.now(),
        attempts: context.attempts,
        takes: context.takes,
      });
      enqueue.sendTo('log', { type: 'set', set });
      enqueue.assign({
        results: [...context.results, set],
        counted: context.counted || set.reps + set.noReps > 0 || set.heldMs > 0,
      });
    }),
    flipSet: enqueueActions(({ context, enqueue }) => {
      enqueue.assign({
        ...freshSet(),
        stepStartedAt: Date.now(),
        camera: flip(context),
        flipPending: true,
      });
      enqueue.sendTo('recorder', ({ context }) => traceStage(context, 'waiting'));
    }),
  },
  guards: {
    unavailable: ({ context }) => context.broken !== null || context.away,
    waiting: ({ context }) => context[lastExercise(context).exercise].phase === 'waiting',
    isLast: ({ context }) => isLast(context),
    nextIsRest: ({ context }) => nextIsRest(context),
    samePlacement: ({ context }) => samePlacement(context),
    restIsTimed: ({ context }) => current(context).goal.type === 'seconds',
  },
  delays: {
    idle: IDLE_MS,
    rest: ({ context }) => {
      const goal = current(context).goal;
      return goal.type === 'seconds' ? goal.n * 1000 : 0;
    },
  },
});

const ADVANCE = [
  { guard: 'isLast', target: 'finished', actions: session.assign({ reachedEnd: true }) },
  { guard: 'nextIsRest', target: 'resting', actions: 'nextStep' },
  {
    guard: 'samePlacement',
    target: 'countdown',
    actions: ['nextStep', session.assign({ countdown: COUNTDOWN_S })],
  },
  { target: 'switching' },
] satisfies Parameters<typeof session.createStateConfig>[0]['always'];

export const workoutSession = session.createMachine({
  context: ({ input }) => {
    const steps = expand(sessionOn(input.challenge, input.day));
    const lowSpace = input.video !== undefined && !roomToFilm();
    return {
      ...freshSet(),
      workoutId: input.workoutId,
      target: input.target,
      start: input.start,
      landmarker: null,
      onPose: input.onPose,
      video: lowSpace ? undefined : input.video,
      videoLost: false,
      lowSpace,
      steps,
      details: stepDetails(steps),
      counted: false,
      onFailure: input.onFailure,
      step: 0,
      stepS: 0,
      countdown: COUNTDOWN_S,
      reachedEnd: false,
      elapsedS: 0,
      trackingS: 0,
      feedbackEligible: false,
      muted: false,
      skeleton: true,
      camera: 'front',
      flipPending: false,
      caption: null,
      flash: null,
      results: [],
      take: null,
      away: false,
      broken: null,
      cameraTry: 0,
    };
  },
  invoke: [
    { src: 'awake', id: 'awake', input: ({ context }) => context.workoutId },
    { src: 'noReplay', id: 'noReplay' },
    { src: 'landmarker' },
    { src: 'away' },
    { src: 'speech', id: 'speech' },
    {
      src: 'orientation',
      id: 'orientation',
      input: ({ context }) => lockFor(context),
    },
    {
      src: 'camcorder',
      id: 'camcorder',
      input: ({ context, self }) => ({
        video: context.video,
        onTake: (event) => self.getSnapshot().children.recorder?.send(event),
      }),
    },
    {
      src: 'recorder',
      id: 'recorder',
    },
    {
      src: 'log',
      id: 'log',
      input: ({ context: { workoutId, target, start } }) => ({ workoutId, target, start }),
    },
  ],
  on: {
    ready: { actions: assign({ landmarker: ({ event }) => event.landmarker }) },
    pose: {
      actions: ({ context, event }) => context.onPose?.(event.result, NOT_LIVE, context.skeleton),
    },
    tick: { actions: 'elapse' },
    away: { actions: [assign({ away: true }), cancel('idle'), raise({ type: 'pause' })] },
    back: { actions: assign({ away: false }) },
    cameraFailed: {
      actions: [
        assign({
          broken: ({ context }) => (context.broken === 'tracking' ? 'tracking' : 'camera'),
          feedbackEligible: true,
        }),
        raise({ type: 'pause' }),
      ],
    },
    trackingFailed: {
      actions: [assign({ broken: 'tracking', feedbackEligible: true }), raise({ type: 'pause' })],
    },
    toggleVoice: { actions: assign({ muted: ({ context }) => !context.muted }) },
    toggleSkeleton: { actions: assign({ skeleton: ({ context }) => !context.skeleton }) },
    say: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        enqueue.assign({ caption: event.text });
        enqueue.cancel('caption');
        enqueue.raise({ type: 'captionOff' }, { id: 'caption', delay: CAPTION_MS });
        if (!context.muted) enqueue.sendTo('speech', { type: 'say', text: event.text });
      }),
    },
    rolling: {
      actions: assign(({ context, event, self }) => {
        const current = event.setId === context.setId;
        if (!current && !context.results.some((set) => set.id === event.setId)) return {};
        return {
          ...(current ? { takes: [...context.takes, event.uri] } : {}),
          ...(current && self.getSnapshot().matches({ counting: 'filming' })
            ? { take: event.uri }
            : {}),
          results: context.results.map((set) =>
            set.id === event.setId ? { ...set, takes: [...set.takes, event.uri] } : set,
          ),
        };
      }),
    },
    // shortcut: a take the OS ended leaves the rest of the set unfilmed; roll again if that happens often.
    taken: {
      actions: enqueueActions(({ context: c, event: { uri, ok }, enqueue }) => {
        if (c.take === uri) enqueue.assign({ take: null });
        if (c.video !== undefined && !roomToFilm()) enqueue.assign({ lowSpace: true });
        if (!ok)
          enqueue.assign({
            takes: without(c.takes, uri),
            results: c.results.map((set) => ({ ...set, takes: without(set.takes, uri) })),
          });
      }),
    },
    videoLost: { actions: [sendTo('camcorder', { type: 'lost' }), assign({ videoLost: true })] },
    cameraReady: { actions: assign({ flipPending: false }) },
    flashOff: { actions: assign({ flash: null }) },
    captionOff: { actions: assign({ caption: null }) },
  },
  initial: 'counting',
  states: {
    counting: {
      entry: [
        assign({ stepStartedAt: ({ context }) => context.stepStartedAt ?? Date.now() }),
        sendTo('recorder', ({ context }) => traceStage(context, 'waiting')),
      ],
      invoke: { src: 'ticker' },
      initial: 'ready',
      states: {
        flipping: {
          entry: 'waitIdle',
          exit: cancel('idle'),
          on: {
            idleEnded: { actions: raise({ type: 'end' }) },
            back: { actions: [assign({ away: false }), 'waitIdle'] },
            pose: {
              actions: ({ context, event }) =>
                context.onPose?.(event.result, NOT_LIVE, context.skeleton),
            },
            cameraReady: { target: 'ready', actions: assign({ flipPending: false }) },
          },
        },
        ready: {
          entry: 'waitIdle',
          exit: cancel('idle'),
          on: {
            idleEnded: { actions: raise({ type: 'end' }) },
            back: { actions: [assign({ away: false }), 'waitIdle'] },
          },
          always: [
            { guard: ({ context }) => context.flipPending, target: 'flipping' },
            {
              guard: ({ context, event }) =>
                event.type === 'pose' &&
                context[lastExercise(context).exercise].phase !== 'waiting',
              target: 'filming',
            },
          ],
        },
        filming: {
          initial: 'active',
          states: {
            active: { always: { guard: 'waiting', target: 'idle' } },
            idle: {
              entry: 'waitIdle',
              exit: cancel('idle'),
              on: {
                idleEnded: { actions: raise({ type: 'end' }) },
                back: { actions: [assign({ away: false }), 'waitIdle'] },
              },
              always: {
                guard: ({ context }) => context[lastExercise(context).exercise].phase !== 'waiting',
                target: 'active',
              },
            },
          },
          entry: enqueueActions(({ context, enqueue }) => {
            if (context.lowSpace) return;
            if (context.video !== undefined && !roomToFilm()) enqueue.assign({ lowSpace: true });
            else enqueue.sendTo('camcorder', { type: 'roll', setId: context.setId });
          }),
          exit: [sendTo('camcorder', { type: 'cut' }), assign({ take: null })],
        },
      },
      on: {
        tick: {
          actions: [
            'elapse',
            assign({
              trackingS: ({ context }) =>
                context.trackingS +
                (context.framed &&
                !context.flipPending &&
                context[lastExercise(context).exercise].phase !== 'waiting'
                  ? 1
                  : 0),
            }),
          ],
        },
        pose: { actions: 'countFrame' },
        next: 'ending',
        pause: 'paused',
        flipCamera: {
          guard: ({ context }) => !started(context),
          target: '.flipping',
          actions: 'flipSet',
        },
        end: { target: 'finished', actions: 'saveSet' },
      },
      always: [
        { guard: 'unavailable', target: 'paused' },
        {
          guard: ({ context }) =>
            done(current(context).goal, context[lastExercise(context).exercise]),
          target: 'ending',
        },
      ],
    },
    paused: {
      entry: [
        'waitIdle',
        assign(({ context }) => expireCounter(context, lastExercise(context).exercise)),
        sendTo('recorder', ({ context }) => traceStage(context, 'paused')),
      ],
      exit: cancel('idle'),
      on: {
        idleEnded: { actions: raise({ type: 'end' }) },
        back: { actions: [assign({ away: false }), 'waitIdle'] },
        pose: { actions: 'suspendedFrame' },
        resume: [
          {
            guard: ({ context }) => context.broken === 'camera',
            target: 'counting',
            actions: assign({ broken: null, cameraTry: ({ context }) => context.cameraTry + 1 }),
          },
          { target: 'counting' },
        ],
        restart: {
          guard: ({ context }) => context.broken === null,
          target: 'counting',
          actions: assign(() => freshSet()),
        },
        end: [
          {
            guard: ({ context }) => context.stepStartedAt !== null,
            target: 'finished',
            actions: 'saveSet',
          },
          { target: 'finished' },
        ],
      },
    },
    ending: {
      entry: [
        'saveSet',
        enqueueActions(({ context, enqueue }) => {
          const step = lastExercise(context);
          enqueue.raise({
            type: 'say',
            text: completedSetPhrase(step, context[step.exercise], context.steps[context.step + 1]),
          });
        }),
      ],
      always: ADVANCE,
    },
    countdown: {
      always: { guard: 'unavailable', target: 'paused' },
      entry: enqueueActions(({ context, enqueue }) => {
        enqueue.sendTo('recorder', traceStage(context, 'countdown'));
        if (context.countdown < COUNTDOWN_S)
          enqueue.raise({ type: 'say', text: String(context.countdown) });
      }),
      after: {
        1000: [
          {
            guard: ({ context }) => context.countdown > 1,
            target: 'countdown',
            reenter: true,
            actions: assign({ countdown: ({ context }) => context.countdown - 1 }),
          },
          { target: 'counting' },
        ],
      },
      on: {
        pose: { actions: 'suspendedFrame' },
        pause: 'paused',
        end: 'finished',
        next: 'counting',
      },
    },
    resting: {
      entry: 'waitIdle',
      exit: cancel('idle'),
      invoke: { src: 'ticker' },
      after: {
        rest: {
          guard: 'restIsTimed',
          actions: [
            assign(({ context }) => {
              const goal = current(context).goal;
              if (goal.type !== 'seconds') return {};
              return { elapsedS: context.elapsedS + goal.n - context.stepS, stepS: goal.n };
            }),
            raise({ type: 'next' }),
          ],
        },
      },
      on: {
        pose: { actions: ({ context, event }) => context.onPose?.(event.result, NOT_LIVE, false) },
        idleEnded: {
          guard: ({ context }) => current(context).goal.type === 'max',
          actions: raise({ type: 'end' }),
        },
        back: { actions: [assign({ away: false }), 'waitIdle'] },
        next: ADVANCE,
        end: 'finished',
      },
    },
    switching: {
      entry: 'waitIdle',
      exit: cancel('idle'),
      invoke: { src: 'ticker' },
      on: {
        idleEnded: { actions: raise({ type: 'end' }) },
        back: { actions: [assign({ away: false }), 'waitIdle'] },
        end: 'finished',
        next: [
          {
            guard: 'unavailable',
            target: 'paused',
            actions: [
              'nextStep',
              sendTo('orientation', ({ context }) => ({
                type: 'lock',
                orientation: lockFor(context),
              })),
            ],
          },
          {
            target: 'counting',
            actions: [
              'nextStep',
              sendTo('orientation', ({ context }) => ({
                type: 'lock',
                orientation: lockFor(context),
              })),
            ],
          },
        ],
      },
    },
    finished: {
      type: 'parallel',
      entry: [
        stopChild('awake'),
        stopChild('noReplay'),
        sendTo('camcorder', { type: 'wrap' }),
        sendTo('orientation', { type: 'lock', orientation: 'portrait' }),
      ],
      states: {
        files: {
          initial: 'wrapping',
          states: {
            wrapping: {
              always: { guard: ({ context }) => context.video === undefined, target: 'ready' },
              on: { wrapped: 'ready' },
            },
            ready: {},
          },
        },
        decision: {
          initial: 'reviewing',
          states: {
            reviewing: {
              on: {
                save: {
                  target: 'saving',
                  actions: assign({ onLeave: ({ event }) => event.onLeave }),
                },
                discard: {
                  target: 'discarding',
                  actions: assign({ onLeave: ({ event }) => event.onLeave }),
                },
              },
            },
            saving: {
              entry: sendTo('log', { type: 'done' }),
              on: { logSaved: 'kept', logFailed: { target: 'reviewing', actions: 'failed' } },
            },
            discarding: {
              entry: sendTo('log', { type: 'discard' }),
              on: {
                logDiscarded: 'discarded',
                logFailed: { target: 'reviewing', actions: 'failed' },
              },
            },
            kept: { entry: ({ context }) => context.onLeave?.() },
            discarded: { entry: ({ context }) => context.onLeave?.() },
          },
        },
      },
    },
  },
});
