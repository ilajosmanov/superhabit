import type { ApiProvider, CallApiContextParams, ProviderResponse } from 'promptfoo';
import { z } from 'zod';

import { lookedBack } from '../src/coach/prompt';
import { coachModel, writeNext, writeReview } from '../src/coach/write';
import { REQUESTS } from './coach-cases';

const usageSchema = z.object({
  usage: z.object({
    input_tokens: z.number(),
    output_tokens: z.number(),
    input_tokens_details: z.object({ cached_tokens: z.number() }),
    cost: z.number().optional(),
  }),
});

const refusedSchema = z.object({
  input: z.tuple(
    [z.unknown(), z.unknown(), z.object({ content: z.tuple([z.object({ text: z.string() })]) })],
    z.unknown(),
  ),
});

function counting() {
  const step = {
    ms: 0,
    asks: 0,
    prompt: 0,
    completion: 0,
    cached: 0,
    cost: 0,
    refusals: new Array<string>(),
  };
  const counted: typeof fetch = async (input, init) => {
    const asked = refusedSchema.safeParse(
      JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
    );
    if (asked.data) step.refusals.push(asked.data.input[2].content[0].text);
    const response = await fetch(input, init);
    const usage = usageSchema.safeParse(await response.clone().json()).data?.usage;
    step.asks += 1;
    step.prompt += usage?.input_tokens ?? 0;
    step.cached += usage?.input_tokens_details.cached_tokens ?? 0;
    step.completion += usage?.output_tokens ?? 0;
    step.cost += usage?.cost ?? 0;
    return response;
  };
  const timed = async <T>(write: (model: ReturnType<typeof coachModel>) => Promise<T>) => {
    const start = performance.now();
    const answer = await write(coachModel(process.env.OPENCODE_API_KEY ?? '', counted));
    step.ms = Math.round(performance.now() - start);
    return answer;
  };
  return { step, timed };
}

export default class CoachProvider implements ApiProvider {
  id = () => 'writeReview + writeNext';

  async callApi(_: string, context?: CallApiContextParams): Promise<ProviderResponse> {
    const name = context?.vars.case;
    const request = typeof name === 'string' && REQUESTS.get(name);
    if (!request) return { error: 'no such case' };
    const looking = counting();
    const planning = counting();
    const steps = { review: looking.step, next: planning.step };
    const result = (fields: ProviderResponse): ProviderResponse => ({
      ...fields,
      tokenUsage: {
        prompt: looking.step.prompt + planning.step.prompt,
        completion: looking.step.completion + planning.step.completion,
        cached: looking.step.cached + planning.step.cached,
        numRequests: looking.step.asks + planning.step.asks,
        total:
          looking.step.prompt +
          looking.step.completion +
          planning.step.prompt +
          planning.step.completion,
      },
      cost: looking.step.cost + planning.step.cost,
      metadata: steps,
    });
    const review = await looking.timed((model) =>
      writeReview(model, { month: request.month, before: request.before }),
    );
    if (!review) return result({ error: `review refused after ${looking.step.asks} asks` });
    const next = await planning.timed((model) =>
      writeNext(model, { ...request, review: lookedBack(review) }),
    );
    if (!next) return result({ error: `challenges refused after ${planning.step.asks} asks` });
    return result({ output: { review, next } });
  }
}
