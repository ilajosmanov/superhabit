import {
  enqueueActions,
  fromPromise,
  setup,
  toPromise,
  type ActorRefFrom,
  type DoneActorEvent,
  type ErrorActorEvent,
} from 'xstate';

import { call, Refused } from '@/account/call';
import { SessionGone } from '@/account/server';
import { sessionNow } from '@/account/store';
import { jobSchema, POLL_INTERVAL, type Job } from './job';
import { readReport, WRITING_TIMEOUT, type Report } from './report';
import { kept, keepReport, type News } from './store';
import { account } from '@/storage/account';
import { warn } from '@/lib/log';

export const JOB = '/coach/job';

export type Answer = Report | 'same' | 'none' | 'dropped';

export function answerFor(session: string, json: unknown): Answer {
  const report = readReport(json);
  if (sessionNow() !== session || account()?.signedOut) return 'dropped';
  return report ?? 'none';
}

export class JobFailed extends Error {
  override name = 'JobFailed';
}

const pause = (signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Error('stopped'));
    const timer = setTimeout(resolve, POLL_INTERVAL);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('stopped'));
      },
      { once: true },
    );
  });

const passing = (error: unknown) =>
  !(error instanceof SessionGone) &&
  !(error instanceof Refused && error.status < 500 && error.status !== 429);

async function finished(job: string, signal: AbortSignal): Promise<unknown> {
  let failing: number | null = null;
  for (;;) {
    await pause(signal);
    let answer: Job;
    try {
      answer = jobSchema.parse(await call(`${JOB}/${job}`, { signal }));
    } catch (error) {
      failing ??= Date.now();
      if (!passing(error) || Date.now() - failing >= WRITING_TIMEOUT) throw error;
      continue;
    }
    failing = null;
    if (answer.status === 'running') continue;
    if (answer.status === 'written') return answer.report;
    if (answer.status === 'refused') return null;
    throw new JobFailed('the coach could not write');
  }
}

type Following = { job: string; news: News; session: string };

const committed = (answer: Answer, news: News): Answer => {
  if (typeof answer !== 'object' || JSON.stringify(answer) === JSON.stringify(kept()?.report))
    return answer;
  return keepReport(answer, news) ? answer : 'dropped';
};

const follow = fromPromise<Answer, Following>(async ({ input: { job, news, session }, signal }) => {
  const json = await finished(job, signal);
  return committed(answerFor(session, json), news);
});

const without = (jobs: readonly string[], job: string) => jobs.filter((id) => id !== job);

export const followers = setup<
  { jobs: readonly string[] },
  ({ type: 'follow' } & Following) | DoneActorEvent<Answer> | ErrorActorEvent,
  { follow: typeof follow }
>({
  actors: { follow },
}).createMachine({
  context: { jobs: [] },
  on: {
    follow: {
      actions: enqueueActions(({ context: { jobs }, event: { job, news, session }, enqueue }) => {
        if (jobs.includes(job)) return;
        enqueue.spawnChild('follow', { id: job, input: { job, news, session } });
        enqueue.assign({ jobs: [...jobs, job] });
      }),
    },
    'xstate.done.actor.*': {
      actions: enqueueActions(({ context: { jobs }, event: { actorId }, enqueue }) => {
        enqueue.stopChild(actorId);
        enqueue.assign({ jobs: without(jobs, actorId) });
      }),
    },
    'xstate.error.actor.*': {
      actions: enqueueActions(({ context: { jobs }, event: { actorId, error }, enqueue }) => {
        enqueue(() => warn('coach', 'a followed job failed', error));
        enqueue.stopChild(actorId);
        enqueue.assign({ jobs: without(jobs, actorId) });
      }),
    },
  },
});

export type Followers = ActorRefFrom<typeof followers>;

export function followed(followers: Followers, following: Following): Promise<Answer> {
  followers.send({ type: 'follow', ...following });
  const follower = followers.getSnapshot().children[following.job];
  if (!follower) throw new Error(`job ${following.job} has no follower`);
  return toPromise(follower);
}
