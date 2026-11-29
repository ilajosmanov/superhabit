import { getNetworkStateAsync } from 'expo-network';
import { assign, fromPromise, setup } from 'xstate';

import { setAds } from './ads';
import { thrown, whyCallFailed, type CallFailure } from './call';
import { setSharing } from './consent';
import { adsAsked } from './install-facts';
import { adsAnswered, type ConsentKind } from './store';
import { warn } from '@/lib/log';

const online = fromPromise(
  async () => (await getNetworkStateAsync()).isInternetReachable !== false,
);

type Answers = { traces: boolean; ads: boolean | null };

async function answer({ traces, ads }: Answers) {
  await setSharing(traces);
  if (ads !== null) await setAds(ads);
}

const saving = fromPromise<void, Answers>(({ input }) => answer(input));
// shortcut: after a new policy, a yes under the old one stays on the server with the traces it shared
// (nothing new goes up: uploads need the current policy's yes). Decide whether a no withdraws it before
// `POLICY_VERSION` first changes for real users.
const declineBehind = ({ context }: { context: { asksAds: boolean } }) =>
  void Promise.resolve()
    .then(() => answer({ traces: false, ads: context.asksAds ? false : null }))
    .catch((error: unknown) => warn('consent', 'no not kept', error));

export const askConsent = setup<
  { traces: boolean; ads: boolean; asksAds: boolean; error: CallFailure | null },
  | { type: 'toggle'; kind: ConsentKind; on: boolean }
  | { type: 'save' }
  | { type: 'acceptAll' }
  | { type: 'dismiss' },
  {
    online: typeof online;
    saving: typeof saving;
    whyCallFailed: typeof whyCallFailed;
  }
>({ actors: { online, saving, whyCallFailed } }).createMachine({
  context: () => ({
    traces: false,
    ads: false,
    asksAds: adsAsked && !adsAnswered(),
    error: null,
  }),
  initial: 'checking',
  states: {
    checking: {
      invoke: {
        src: 'online',
        onDone: [{ guard: ({ event }) => event.output, target: 'asking' }, { target: 'done' }],
        onError: 'done',
      },
    },
    asking: {
      on: {
        toggle: {
          actions: assign(({ event }) =>
            event.kind === 'traces' ? { traces: event.on } : { ads: event.on },
          ),
        },
        save: { target: 'saving', actions: assign({ error: null }) },
        acceptAll: {
          target: 'saving',
          actions: assign({ traces: true, ads: true, error: null }),
        },
        dismiss: [
          { guard: ({ context }) => context.error !== null, target: 'done' },
          { target: 'done', actions: declineBehind },
        ],
      },
    },
    saving: {
      on: { dismiss: { target: 'done', actions: declineBehind } },
      invoke: {
        src: 'saving',
        input: ({ context }) => ({
          traces: context.traces,
          ads: context.asksAds ? context.ads : null,
        }),
        onDone: 'done',
        onError: {
          target: 'failing',
          actions: ({ event }) => warn('consent', 'answer not sent', event.error),
        },
      },
    },
    failing: {
      on: { dismiss: 'done' },
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'asking', actions: assign({ error: ({ event }) => event.output }) },
        onError: { target: 'asking', actions: assign({ error: 'failed' }) },
      },
    },
    done: { type: 'final' },
  },
});
