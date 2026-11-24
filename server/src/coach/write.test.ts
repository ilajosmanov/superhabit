import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { TODAY, TWO_MONTHS } from './__fixtures__/two-months';
import { digest } from './digest';
import type { NextRequest } from './prompt';
import { coachModel, writeNext, writeReview } from './write';

const lunges = {
  name: 'Lunges, lighter',
  days: 14,
  plan: {
    shape: 'rounds',
    rounds: 3,
    steps: [{ exercise: 'lunge', amount: 10, growTo: null, test: false }],
  },
  rest: 60,
  why: 'Three rounds of 12 lunges felt too hard, so try 10.',
};
const line = (exercise: string, text: string, chart: string) => ({ exercise, text, chart });
const review = {
  summary: 'You trained 21 days, all on weekdays.',
  stronger: [
    line('pushup', 'Your test went from 14 to 19 push-ups.', 'tests'),
    line('plank', 'Your test went from 60 to 85 seconds.', 'tests'),
  ],
  same: [line('squat', 'You did 25 in every set.', 'none')],
  weaker: [line('lunge', '8 of your 12 lunge sets stopped short.', 'missed')],
  focus: 'Lighter lunges',
  remember: 'Lunges felt too hard. Push-ups and plank keep going up.',
};
const month = digest(TWO_MONTHS, TODAY);
const request: NextRequest = {
  month,
  profile: { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
  review: {
    focus: 'Lighter lunges',
    stronger: ['pushup', 'plank'],
    same: ['squat'],
    weaker: ['lunge'],
    remember: 'Lunges felt too hard. Push-ups and plank keep going up.',
  },
  before: null,
};
const lighter = { suggestions: [lunges] };
const longerPlank = {
  suggestions: [
    {
      ...lunges,
      name: 'Longer plank',
      plan: {
        shape: 'rounds',
        rounds: 1,
        steps: [{ exercise: 'plank', amount: 60, growTo: null, test: false }],
      },
      why: 'Your plank goes from 45 to 60 seconds.',
    },
  ],
};

const text = (answer: object) => [
  {
    id: 'msg_test',
    type: 'message',
    status: 'completed',
    role: 'assistant',
    content: [{ type: 'output_text', text: JSON.stringify(answer), annotations: [] }],
  },
];
const thinkingOnly = [{ id: 'rs_test', type: 'reasoning', summary: [] }];

function gateway(outputs: unknown[][]) {
  const asked: { input: { content: { text: string }[] }[] }[] = [];
  const fetch = vi.fn(async (_: unknown, init?: RequestInit) => {
    asked.push(JSON.parse(typeof init?.body === 'string' ? init.body : ''));
    const output = outputs.shift();
    return Response.json({
      id: 'resp_test',
      object: 'response',
      created_at: 0,
      status: output === thinkingOnly ? 'incomplete' : 'completed',
      ...(output === thinkingOnly && { incomplete_details: { reason: 'max_output_tokens' } }),
      model: 'gpt-6-luna',
      output,
      usage: {
        input_tokens: 1,
        output_tokens: 3000,
        total_tokens: 3001,
        input_tokens_details: { cached_tokens: 0 },
        output_tokens_details: { reasoning_tokens: 3000 },
      },
    });
  });
  return { model: coachModel('opencode-test', fetch), asked };
}

describe('asking the model', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks once more and then gives up when the model answers with no text', async () => {
    const { model, asked } = gateway([thinkingOnly, thinkingOnly]);
    expect(await writeReview(model, { month, before: null })).toBeNull();
    expect(asked).toHaveLength(2);
  });

  it('refuses a look back in gym words, and says why on the second ask', async () => {
    const { model, asked } = gateway([text({ ...review, focus: 'More volume' }), text(review)]);
    expect(await writeReview(model, { month, before: null })).toEqual(review);
    expect(asked[1].input[2].content[0].text).toContain('says "volume"');
  });

  it('refuses suggestions that break a rule that protects the person, and says why on the second ask', async () => {
    const { model, asked } = gateway([text(longerPlank), text(lighter)]);
    expect(await writeNext(model, request)).toEqual(lighter);
    expect(asked).toHaveLength(2);
    expect(asked[1].input[2].content[0].text).toContain(
      '"Longer plank" asks 60 plank in one set, more than a fifth above the 45 of "Basics, more push-ups", where they trained it most',
    );
  });
});
