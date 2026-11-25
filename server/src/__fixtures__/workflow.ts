import type { WorkflowStep } from 'cloudflare:workers';

import { coachJob, type CoachParams } from '../coach/workflow';
import type { Bindings } from '../env';

type Params = Readonly<CoachParams>;
type Instance = { params: Params; status: InstanceStatus['status']; error?: unknown };

export const workflow = { instances: new Map<string, Instance>(), down: false };

const unused = async () => {
  throw new Error('not in the test stand-in');
};

class Handle implements WorkflowInstance {
  id: string;
  constructor(id: string) {
    this.id = id;
  }
  async status() {
    return { status: workflow.instances.get(this.id)?.status ?? 'unknown' };
  }
  pause = unused;
  resume = unused;
  async terminate() {
    const instance = workflow.instances.get(this.id);
    if (instance) instance.status = 'terminated';
  }
  restart = unused;
  delete = unused;
  sendEvent = unused;
  subscribe = unused;
}

export class Jobs implements Workflow<Params> {
  async create(options?: WorkflowInstanceCreateOptions<Params>) {
    if (workflow.down) throw new Error('workflows are down');
    const { id, params } = options ?? {};
    if (!id || !params) throw new Error('a coach job needs its id and params');
    if (workflow.instances.has(id)) throw new Error('instance.already_exists');
    workflow.instances.set(id, { params, status: 'queued' });
    return new Handle(id);
  }
  async get(id: string) {
    if (!workflow.instances.has(id)) throw new Error('instance.not_found');
    return new Handle(id);
  }
  createBatch = unused;
  deleteBatch = unused;
}

type Before = Record<string, () => Promise<unknown>>;

class PassThrough implements WorkflowStep {
  before: Before;
  constructor(before: Before) {
    this.before = before;
  }
  async do<T>(name: string, ...rest: unknown[]): Promise<T> {
    const callback = rest.findLast((arg): arg is () => Promise<T> => typeof arg === 'function');
    if (!callback) throw new Error('a step needs a callback');
    await this.before[name]?.();
    return callback();
  }
  sleep = unused;
  sleepUntil = unused;
  waitForEvent = unused;
}

export async function runJobs(env: Bindings, before: Before = {}) {
  for (const [instanceId, instance] of workflow.instances) {
    if (instance.status !== 'queued') continue;
    instance.status = 'running';
    try {
      await coachJob(
        env,
        { instanceId, payload: instance.params, timestamp: new Date(), workflowName: 'test' },
        new PassThrough(before),
      );
      instance.status = 'complete';
    } catch (error) {
      instance.status = 'errored';
      instance.error = error;
    }
  }
}
