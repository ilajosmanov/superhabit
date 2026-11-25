import * as Sentry from '@sentry/cloudflare';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { TODAY, TWO_MONTHS } from './__fixtures__/two-months';
import { digest } from './digest';
import type { NextRequest } from './prompt';
import { coachModel, writeNext, writeReview } from './write';

const lunges = {
  name: 'Lunges, lighter',
  days: 30,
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
  shape: 'Push-ups and plank reach further than a month ago.',
  stronger: [
    line('pushup', 'Your tests keep climbing.', 'best'),
    line('plank', 'You hold longer every week.', 'best'),
  ],
  same: [line('squat', 'You did 25 in every set.', 'none')],
  weaker: [line('lunge', 'Most of your lunge sets stopped short.', 'missed')],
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
const bridges = {
  ...lunges,
  name: 'Bridges, new',
  plan: {
    shape: 'rounds',
    rounds: 3,
    steps: [{ exercise: 'glute-bridge', amount: 12, growTo: null, test: false }],
  },
  why: 'Something new for your legs, at an easy start.',
};
const basics = {
  ...lunges,
  name: 'Basics, tested',
  plan: {
    shape: 'rounds',
    rounds: 3,
    steps: [
      { exercise: 'squat', amount: 25, growTo: null, test: true },
      { exercise: 'pushup', amount: 12, growTo: null, test: true },
    ],
  },
  why: 'Squats hold at 25 and push-ups at 12, with a test on the last day.',
};
const plank = {
  ...lunges,
  name: 'Plank, held',
  plan: {
    shape: 'rounds',
    rounds: 1,
    steps: [{ exercise: 'plank', amount: 45, growTo: null, test: false }],
  },
  why: 'Your plank holds at 45 seconds.',
};
const lighter = { suggestions: [basics, lunges, bridges, plank] };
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
const timedOut = new DOMException('The operation was aborted due to timeout', 'TimeoutError');

vi.mock('@sentry/cloudflare', async (original) => ({
  ...(await original<typeof Sentry>()),
  captureException: vi.fn(),
}));

function gateway(outputs: (unknown[] | DOMException)[]) {
  const asked: { input: { content: { text: string }[] }[] }[] = [];
  const fetch = vi.fn(async (_: unknown, init?: RequestInit) => {
    asked.push(JSON.parse(typeof init?.body === 'string' ? init.body : ''));
    const output = outputs.shift();
    if (output === timedOut) throw timedOut;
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

  it('asks three times and then gives up when the model answers with no text', async () => {
    const { model, asked } = gateway([thinkingOnly, thinkingOnly, thinkingOnly]);
    expect(await writeReview(model, { month, before: null })).toBeNull();
    expect(asked).toHaveLength(3);
  });

  it('takes a third answer after two refused for different reasons', async () => {
    const { model, asked } = gateway([
      text(longerPlank),
      text({ suggestions: [lunges] }),
      text(lighter),
    ]);
    expect(await writeNext(model, request)).toEqual(lighter);
    expect(asked).toHaveLength(3);
  });

  it('takes on the third ask a plan refused twice only for asking too little', async () => {
    const thin = { suggestions: [lunges] };
    const { model, asked } = gateway([text(thin), text(thin), text(thin)]);
    expect(await writeNext(model, request)).toEqual(thin);
    expect(asked).toHaveLength(3);
  });

  it('keeps a plan that only asked too little when the answers after it ask too much', async () => {
    const thin = { suggestions: [lunges] };
    const { model, asked } = gateway([text(thin), text(longerPlank), text(longerPlank)]);
    expect(await writeNext(model, request)).toEqual(thin);
    expect(asked).toHaveLength(3);
  });

  it('keeps an answer that only missed a wish when a later ask times out, and still reports the time-out', async () => {
    const thin = { suggestions: [lunges] };
    const plan = gateway([text(thin), timedOut]);
    expect(await writeNext(plan.model, request)).toEqual(thin);
    expect(plan.asked).toHaveLength(2);
    expect(Sentry.captureException).toHaveBeenCalledWith(timedOut, expect.anything());

    const recites = { ...review, summary: 'You trained on 17 days, up from 13.' };
    const look = gateway([text(recites), text(recites), timedOut]);
    expect(await writeReview(look.model, { month, before: null })).toEqual(recites);
    expect(look.asked).toHaveLength(3);
  });

  it('fails on a time-out when no answer has passed yet', async () => {
    const { model } = gateway([text(longerPlank), timedOut]);
    await expect(writeNext(model, request)).rejects.toBe(timedOut);
  });

  it('tells the plan, and not the look back, the goal each exercise last reached', async () => {
    const { model, asked } = gateway([text(review), text(lighter)]);
    await writeReview(model, { month, before: null });
    await writeNext(model, request);
    const squatsIn = (call: number) =>
      JSON.parse(asked[call].input[1].content[0].text).month.exercises.find(
        ({ exercise }: { exercise: string }) => exercise === 'squat',
      );
    expect(squatsIn(0)).not.toHaveProperty('lastGoal');
    expect(squatsIn(1).lastGoal).toBe(25);
  });

  it('gives up after three plans that ask too much', async () => {
    const { model, asked } = gateway([text(longerPlank), text(longerPlank), text(longerPlank)]);
    expect(await writeNext(model, request)).toBeNull();
    expect(asked).toHaveLength(3);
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
      '"Longer plank" asks 60 plank in one set, more than 57, two thirds of their latest test of 85',
    );
  });

  it('asks again when the plan fills under half their minutes and brings nothing new', async () => {
    const { model, asked } = gateway([text({ suggestions: [lunges] }), text(lighter)]);
    expect(await writeNext(model, request)).toEqual(lighter);
    expect(asked[1].input[2].content[0].text).toContain(
      'under the 600 of "workoutSeconds": bring the day near their 20 minutes with more of squat (up to 90 more reps a day)',
    );
  });

  it('shows the model push-ups that stopped at their goal apart from tests, with no number that mixes them', async () => {
    const { model, asked } = gateway([text(review)]);
    await writeReview(model, { month, before: null });
    const told = JSON.parse(asked[0].input[1].content[0].text);
    const pushups = told.month.exercises.find(
      ({ exercise }: { exercise: string }) => exercise === 'pushup',
    );
    expect(pushups).toMatchObject({
      goalSet: 12,
      limitSet: 19,
      goalSetBefore: 8,
      limitSetBefore: 14,
    });
    expect(pushups).not.toHaveProperty('best');
    expect(pushups).not.toHaveProperty('bestBefore');
    expect(pushups.days[0]).toEqual({
      day: '2026-10-26',
      goalSet: 12,
      limitSet: null,
      reached: [true, true, true],
    });
  });

  it('tells only the challenges what was asked of each exercise, so a smaller goal does not read as weaker in the look back', async () => {
    const { model, asked } = gateway([text(review), text(lighter)]);
    await writeReview(model, { month, before: null });
    await writeNext(model, request);
    const pushupsIn = (call: number) =>
      JSON.parse(asked[call].input[1].content[0].text).month.exercises.find(
        ({ exercise }: { exercise: string }) => exercise === 'pushup',
      );
    expect(pushupsIn(0)).not.toHaveProperty('asked');
    expect(pushupsIn(1).asked).toEqual({ set: 12, day: 36 });
  });

  it('tells the look back which groups the numbers allow, so squats that reached every goal cannot be called weaker', async () => {
    const { model, asked } = gateway([text(review)]);
    await writeReview(model, { month, before: null });
    const groups = Object.fromEntries(
      JSON.parse(asked[0].input[1].content[0].text).month.exercises.map(
        ({ exercise, groups }: { exercise: string; groups: string[] }) => [exercise, groups],
      ),
    );
    expect(groups.squat).toEqual(['same']);
    expect(groups.pushup).toEqual(['stronger']);
    expect(groups.lunge).toContain('weaker');
  });

  it('asks again for a look back that recites two numbers under one chart, and keeps it on the third ask', async () => {
    const recites = { ...review, summary: 'You trained on 17 days, up from 13.' };
    const once = gateway([text(recites), text(review)]);
    expect(await writeReview(once.model, { month, before: null })).toEqual(review);
    expect(once.asked[1].input[2].content[0].text).toContain(
      '"You trained on 17 days, up from 13." has 2 numbers (17, 13), at most one: keep the one that matters and say the rest in words',
    );
    const always = gateway([text(recites), text(recites), text(recites)]);
    expect(await writeReview(always.model, { month, before: null })).toEqual(recites);
    expect(always.asked).toHaveLength(3);
  });

  it('asks again for a summary that runs past its 110 characters, instead of letting the model be cut off mid-sentence', async () => {
    const long = `${'You trained on 17 days, after none in the month before. '.repeat(2)}Weekends were empty.`;
    const { model, asked } = gateway([text({ ...review, summary: long }), text(review)]);
    expect(await writeReview(model, { month, before: null })).toEqual(review);
    expect(JSON.stringify(asked[0])).not.toContain('maxLength');
    expect(asked[1].input[2].content[0].text).toContain('is over 110 characters, write it shorter');
  });
});
