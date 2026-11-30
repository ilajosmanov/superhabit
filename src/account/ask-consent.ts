import { assign, fromPromise, setup } from 'xstate';

import { saveConsent } from './consent';
import { adsAsked } from './install-facts';
import { adsAnswered, type ConsentAnswers, type ConsentKind } from './store';
import { warn } from '@/lib/log';

const saving = fromPromise<void, ConsentAnswers>(({ input }) => saveConsent(input));

const decline = ({ context }: { context: { asksAds: boolean } }) =>
  void saveConsent({ traces: false, ...(context.asksAds && { ads: false }) }).catch(
    (error: unknown) => warn('consent', 'no not kept', error),
  );

export const askConsent = setup<
  { traces: boolean; ads: boolean; asksAds: boolean; error: boolean },
  | { type: 'toggle'; kind: ConsentKind; on: boolean }
  | { type: 'save' }
  | { type: 'acceptAll' }
  | { type: 'dismiss' },
  { saving: typeof saving }
>({ actors: { saving } }).createMachine({
  context: () => ({
    traces: false,
    ads: false,
    asksAds: adsAsked && !adsAnswered(),
    error: false,
  }),
  initial: 'asking',
  states: {
    asking: {
      on: {
        toggle: {
          actions: assign(({ event }) =>
            event.kind === 'traces' ? { traces: event.on } : { ads: event.on },
          ),
        },
        save: { target: 'saving', actions: assign({ error: false }) },
        acceptAll: {
          target: 'saving',
          actions: assign({ traces: true, ads: true, error: false }),
        },
        dismiss: [
          { guard: ({ context }) => context.error, target: 'done' },
          { target: 'done', actions: decline },
        ],
      },
    },
    saving: {
      on: { dismiss: { target: 'done', actions: decline } },
      invoke: {
        src: 'saving',
        input: ({ context }) => ({
          traces: context.traces,
          ...(context.asksAds && { ads: context.ads }),
        }),
        onDone: 'done',
        onError: {
          target: 'asking',
          actions: [
            assign({ error: true }),
            ({ event }) => warn('consent', 'answer not kept', event.error),
          ],
        },
      },
    },
    done: { type: 'final' },
  },
});
