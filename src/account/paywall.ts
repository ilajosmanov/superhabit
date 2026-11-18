import { assign, setup } from 'xstate';

import type { Plan } from './store';

import {
  buyPlan,
  loadPlans,
  purchaseCancelled,
  purchaseProblem,
  purchasesOn,
  restorePro,
  type PurchaseProblem,
} from './purchases';

type Context = {
  plans: Plan[] | null;
  picked: Plan['id'];
  problem: PurchaseProblem | null;
};

/** Cancellation and stale results are quiet returns; only an active entitlement finishes. */
export const paywall = setup<
  Context,
  { type: 'PICK'; plan: Plan['id'] } | { type: 'BUY' } | { type: 'RESTORE' } | { type: 'RETRY' },
  { loadPlans: typeof loadPlans; buyPlan: typeof buyPlan; restorePro: typeof restorePro }
>({ actors: { loadPlans, buyPlan, restorePro } }).createMachine({
  context: { plans: null, picked: 'yearly', problem: null },
  initial: 'loading',
  states: {
    loading: {
      entry: assign({ problem: null }),
      always: {
        guard: () => !purchasesOn,
        target: 'problem',
        actions: assign({ problem: 'unavailable' }),
      },
      invoke: {
        src: 'loadPlans',
        onDone: { target: 'ready', actions: assign({ plans: ({ event }) => event.output }) },
        onError: {
          target: 'problem',
          actions: assign({ problem: ({ event }) => purchaseProblem(event.error) }),
        },
      },
    },
    problem: {
      on: {
        RETRY: 'loading',
        RESTORE: {
          guard: () => purchasesOn,
          target: 'restoring',
          actions: assign({ problem: null }),
        },
      },
    },
    ready: {
      on: {
        PICK: { actions: assign({ picked: ({ event }) => event.plan, problem: null }) },
        BUY: { target: 'buying', actions: assign({ problem: null }) },
        RESTORE: { target: 'restoring', actions: assign({ problem: null }) },
      },
    },
    buying: {
      invoke: {
        src: 'buyPlan',
        input: ({ context }) => context.picked,
        onDone: [
          { guard: ({ event }) => event.output === true, target: 'done' },
          { guard: ({ event }) => event.output === null, target: 'ready' },
          { target: 'ready', actions: assign({ problem: 'unconfirmed' }) },
        ],
        onError: [
          { guard: ({ event }) => purchaseCancelled(event.error), target: 'ready' },
          {
            target: 'ready',
            actions: assign({ problem: ({ event }) => purchaseProblem(event.error, true) }),
          },
        ],
      },
    },
    restoring: {
      invoke: {
        src: 'restorePro',
        onDone: [
          { guard: ({ event }) => event.output === true, target: 'done' },
          { guard: ({ event }) => event.output === null, target: 'returned' },
          { target: 'returned', actions: assign({ problem: 'nothing to restore' }) },
        ],
        onError: {
          target: 'returned',
          actions: assign({ problem: ({ event }) => purchaseProblem(event.error) }),
        },
      },
    },
    returned: {
      always: [
        { guard: ({ context }) => context.plans !== null, target: 'ready' },
        { target: 'problem' },
      ],
    },
    done: { type: 'final' },
  },
});
