import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

import { wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import { it } from 'vite-plus/test';

import { digest, type Training } from '../src/coach/digest';
import { lookedBack, type Before, type NextRequest } from '../src/coach/prompt';
import * as rules from '../src/coach/rules';
import { coachModel, writeNext, writeReview } from '../src/coach/write';
import { checksOf, REQUESTS } from './coach-cases';
import type { Profile } from '@/coach/profile';
import type { Review } from '@/coach/review';
import { EXERCISES } from '@/exercises/registry';

const PLANS = process.env.COACH_COST_PLANS ?? '';
const OUT = process.env.COACH_COST_OUT ?? '';
const LEVELS = (process.env.COACH_COST_EFFORT ?? '').split(',').filter(Boolean);
const RUNS = Number(process.env.COACH_COST_RUNS ?? 8);
const EVAL_RUNS = Number(process.env.COACH_COST_EVAL_RUNS ?? 1);
const AT_ONCE = 2;
const MAX_OUTPUT = Number(process.env.COACH_COST_MAX_OUTPUT ?? 0);
const RATE_LIMIT = /rate limit/i;

type Saved = {
  name: string;
  reviewOn: string;
  training: Training;
  profile: Profile;
  before: Before | null;
  review: Review;
};

type Call = {
  effort: string | null;
  ask: number;
  ms: number;
  error: string | null;
  finish: string | null;
  input: number | null;
  cached: number | null;
  output: number | null;
  reasoning: number | null;
  cost: number | null;
  chars: { system: number; request: number; refusal: number; schema: number };
  refused: string[];
  text: string;
};

type Answer = {
  kind: 'review' | 'plan';
  set: 'eval' | 'month' | 'plans';
  name: string;
  run: number;
  effort: string | null;
  ms: number;
  answered: boolean;
  failed: string[] | null;
  answer: unknown;
  thrown: string | null;
  from: number | null;
  waived: boolean | null;
  calls: Call[];
};

type Message = Parameters<
  NonNullable<LanguageModelMiddleware['wrapGenerate']>
>[0]['params']['prompt'][number];

const textOf = (message: Message) =>
  typeof message.content === 'string'
    ? message.content
    : message.content.map((part) => ('text' in part ? part.text : '')).join('');

const reasonsIn = (text: string) => {
  const bullets = text
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2));
  return bullets.length ? bullets : [text];
};

function recorded(level: string | undefined) {
  const calls: Call[] = [];
  let sent: string | null = null;
  const model = wrapLanguageModel({
    model: coachModel(process.env.OPENCODE_API_KEY ?? ''),
    middleware: {
      specificationVersion: 'v4',
      transformParams: async ({ params }) => {
        const openai = {
          ...params.providerOptions?.openai,
          ...(level && { reasoningEffort: level }),
        };
        sent = typeof openai.reasoningEffort === 'string' ? openai.reasoningEffort : null;
        return {
          ...params,
          ...(MAX_OUTPUT && { maxOutputTokens: MAX_OUTPUT }),
          providerOptions: { ...params.providerOptions, openai },
        };
      },
      wrapGenerate: async ({ doGenerate, params }) => {
        const [system, request, ...rest] = params.prompt;
        const refusal = rest.map(textOf).join('\n');
        const call: Call = {
          effort: sent,
          ask: calls.filter(({ error }) => !error).length + 1,
          ms: 0,
          error: null,
          finish: null,
          input: null,
          cached: null,
          output: null,
          reasoning: null,
          cost: null,
          chars: {
            system: system ? textOf(system).length : 0,
            request: request ? textOf(request).length : 0,
            refusal: refusal.length,
            schema:
              params.responseFormat?.type === 'json'
                ? JSON.stringify(params.responseFormat.schema ?? {}).length
                : 0,
          },
          refused: refusal ? reasonsIn(refusal) : [],
          text: '',
        };
        calls.push(call);
        const start = performance.now();
        try {
          const result = await doGenerate();
          call.ms = Math.round(performance.now() - start);
          call.finish = result.finishReason.unified;
          call.input = result.usage.inputTokens.total ?? null;
          call.cached = result.usage.inputTokens.cacheRead ?? null;
          call.output = result.usage.outputTokens.total ?? null;
          call.reasoning = result.usage.outputTokens.reasoning ?? null;
          const cost = result.usage.raw?.cost;
          call.cost = typeof cost === 'number' ? cost : null;
          call.text = result.content
            .map((part) => (part.type === 'text' ? part.text : ''))
            .join('');
          return result;
        } catch (error) {
          call.ms = Math.round(performance.now() - start);
          call.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
          throw error;
        }
      },
    },
  });
  return { calls, model };
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const waiving: unknown = Reflect.get(rules, 'tooLittle');

async function measured<T>(
  kind: Answer['kind'],
  set: Answer['set'],
  name: string,
  run: number,
  level: string | undefined,
  write: (model: ReturnType<typeof recorded>['model']) => Promise<T | null>,
  waived: (answer: T) => boolean | null = () => null,
): Promise<{ answer: T | null; record: Answer }> {
  const { calls, model } = recorded(level);
  const start = performance.now();
  let answer: T | null = null;
  let thrown: string | null = null;
  try {
    answer = await write(model);
  } catch (error) {
    thrown = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  }
  const asked = calls.filter(({ error }) => !error);
  const plain = answer === null ? null : JSON.parse(JSON.stringify(answer));
  const index = asked.findLastIndex(({ text }) => isDeepStrictEqual(parsed(text), plain));
  const from = answer === null || index < 0 ? null : index + 1;
  return {
    answer,
    record: {
      kind,
      set,
      name,
      run,
      effort: calls[0]?.effort ?? level ?? null,
      ms: Math.round(performance.now() - start),
      answered: answer !== null,
      failed: null,
      answer: plain,
      thrown,
      from,
      waived: answer !== null && from === asked.length && asked.length > 1 ? waived(answer) : null,
      calls,
    },
  };
}

const rotated = <T>(items: T[], by: number) => items.map((_, i) => items[(i + by) % items.length]);

async function pool(jobs: (() => Promise<void>)[]) {
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await job();
    }),
  );
}

const sum = (values: (number | null)[]) => values.reduce<number>((t, v) => t + (v ?? 0), 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : 0);
const p90 = (values: number[]) =>
  values.length ? [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.9) - 1] : 0;
const fixed = (value: number, digits = 1) => value.toFixed(digits);

const exerciseWords = new RegExp(`\\b(${Object.keys(EXERCISES).join('|')})\\b`, 'g');
const shapeOf = (reason: string) =>
  reason
    .replace(/"[^"]*"/g, '"…"')
    .replace(exerciseWords, 'EX')
    .replace(/\d+(\.\d+)?/g, 'N');

const asked = (a: Answer) => a.calls.filter(({ error }) => !error);
const seconds = (a: Answer) => sum(asked(a).map(({ ms }) => ms)) / 1000;
const dollars = (a: Answer) => sum(a.calls.map(({ cost }) => cost));
const limited = (a: Answer) =>
  a.calls.filter(({ error }) => error !== null && RATE_LIMIT.test(error)).length;
const lost = (a: Answer) => !a.answered && a.thrown !== null && RATE_LIMIT.test(a.thrown);

function levelTable(answers: Answer[]) {
  const levels = [...new Set(answers.map(({ effort }) => effort))];
  const lines = [
    'per answer, answers lost to rate limits left out; seconds add up the asks, not the waits after a rate limit',
    'level    kind    n    $/answer   seconds mean/p90  asks  output  reasoning  null  eval passed  rate-limited calls/lost answers',
  ];
  for (const level of levels) {
    const at = answers.filter(({ effort }) => effort === level);
    for (const kind of ['review', 'plan'] as const) {
      const all = at.filter((a) => a.kind === kind);
      const kept = all.filter((a) => !lost(a));
      const per = (pick: (c: Call) => number | null) =>
        mean(kept.map((a) => sum(asked(a).map(pick))));
      const passed =
        kind === 'review'
          ? '-'
          : Array.from({ length: EVAL_RUNS }, (_, run) => {
              const plans = at.filter(
                (a) => a.kind === 'plan' && a.set === 'eval' && a.run === run,
              );
              return `${plans.filter((a) => a.failed?.length === 0).length}/${REQUESTS.size}`;
            }).join(' ');
      lines.push(
        [
          String(level).padEnd(8),
          kind.padEnd(7),
          String(kept.length).padEnd(4),
          `$${fixed(mean(kept.map(dollars)), 5)}`.padEnd(10),
          `${fixed(mean(kept.map(seconds)))}/${fixed(p90(kept.map(seconds)))}`.padEnd(17),
          fixed(mean(kept.map((a) => asked(a).length)), 2).padEnd(5),
          fixed(
            per((c) => c.output),
            0,
          ).padEnd(7),
          fixed(
            per((c) => c.reasoning),
            0,
          ).padEnd(10),
          String(kept.filter((a) => !a.answered).length).padEnd(5),
          passed.padEnd(12),
          `${sum(all.map(limited))}/${all.filter(lost).length}`,
        ].join(' '),
      );
    }
    const review = mean(at.filter((a) => a.kind === 'review' && !lost(a)).map(dollars));
    const plan = mean(at.filter((a) => a.kind === 'plan' && !lost(a)).map(dollars));
    lines.push(`${String(level).padEnd(8)} a review and a plan: $${fixed(review + plan, 5)}`);
  }
  const failures = answers.filter((a) => a.failed?.length);
  if (failures.length) lines.push('', 'eval checks failed');
  for (const a of failures)
    lines.push(`${a.effort} run ${a.run} ${a.name}: ${a.failed?.join('; ')}`);
  return lines.join('\n');
}

function detail(level: string | null, answers: Answer[]) {
  const lines: string[] = [];
  const row = (label: string, group: Answer[]) => {
    const per = (pick: (c: Call) => number | null) => group.map((a) => sum(asked(a).map(pick)));
    const columns: [string, number[]][] = [
      ['asks', group.map((a) => asked(a).length)],
      ['seconds', group.map(seconds)],
      ['input', per((c) => c.input)],
      ['cached', per((c) => c.cached)],
      ['output', per((c) => c.output)],
      ['reasoning', per((c) => c.reasoning)],
    ];
    lines.push(
      `${label.padEnd(16)} n=${String(group.length).padEnd(4)} ${columns
        .map(([name, values]) => `${name} ${fixed(mean(values))}/${fixed(p90(values))}`)
        .join('  ')}  second asks ${group.filter((a) => asked(a).length >= 2).length}, third ${
        group.filter((a) => asked(a).length >= 3).length
      }, null ${group.filter((a) => !a.answered && !lost(a)).length}, lost to rate limits ${
        group.filter(lost).length
      }, rate-limited calls ${sum(group.map(limited))}, waived ${
        group.filter((a) => a.waived).length
      }, kept ${group.filter((a) => a.from !== null && a.from < asked(a).length).length}, unmatched ${
        group.filter((a) => a.answered && a.from === null).length
      }, call errors ${sum(group.map((a) => a.calls.length - asked(a).length))}, thrown ${
        group.filter((a) => a.thrown).length
      }, gateway cost ${fixed(sum(group.flatMap((a) => a.calls.map((c) => c.cost))), 4)}`,
    );
  };
  lines.push('', `== reasoning effort ${level}`, '', 'mean/p90 per answer');
  for (const kind of ['review', 'plan'] as const) {
    row(
      `${kind} all`,
      answers.filter((a) => a.kind === kind),
    );
    for (const set of ['eval', 'month', 'plans'] as const) {
      const group = answers.filter((a) => a.kind === kind && a.set === set);
      if (group.length) row(`${kind} ${set}`, group);
    }
  }
  const plans = answers.filter((a) => a.set === 'plans');
  row(
    'plan plans run 0',
    plans.filter((a) => a.run === 0),
  );
  row(
    'plan plans rerun',
    plans.filter((a) => a.run > 0),
  );
  lines.push('', 'per ask, successful calls');
  for (const kind of ['review', 'plan'] as const) {
    const calls = answers
      .filter((a) => a.kind === kind)
      .flatMap((a) => a.calls.filter((c) => !c.error));
    for (const ask of [1, 2, 3]) {
      const these = calls.filter((c) => c.ask === ask);
      if (!these.length) continue;
      lines.push(
        `${kind} ask ${ask}: n=${these.length} seconds ${fixed(mean(these.map((c) => c.ms / 1000)))}/${fixed(p90(these.map((c) => c.ms / 1000)))} input ${fixed(mean(these.map((c) => c.input ?? 0)))} cached ${fixed(mean(these.map((c) => c.cached ?? 0)))} output ${fixed(mean(these.map((c) => c.output ?? 0)))} reasoning ${fixed(mean(these.map((c) => c.reasoning ?? 0)))} empty text ${these.filter((c) => !c.text).length} finish ${[...new Set(these.map((c) => c.finish))].join(',')}`,
      );
    }
    const input = sum(calls.map((c) => c.input));
    const later = sum(calls.filter((c) => c.ask > 1).map((c) => c.input));
    lines.push(
      `${kind}: input over all asks ${input}, from second and third asks ${later} (${fixed((100 * later) / (input || 1))}%)`,
    );
    const chars = calls.filter((c) => c.ask === 1).map((c) => c.chars);
    const parts = {
      system: mean(chars.map((c) => c.system)),
      request: mean(chars.map((c) => c.request)),
      schema: mean(chars.map((c) => c.schema)),
    };
    const all = parts.system + parts.request + parts.schema || 1;
    lines.push(
      `${kind} first ask chars: instructions ${fixed(parts.system, 0)} (${fixed((100 * parts.system) / all)}%), request ${fixed(parts.request, 0)} (${fixed((100 * parts.request) / all)}%), schema ${fixed(parts.schema, 0)} (${fixed((100 * parts.schema) / all)}%)`,
    );
  }
  lines.push('', 'refusal reasons by extra asks they were sent with (an ask can carry several)');
  const counts = new Map<string, { asks: number; share: number; example: string }>();
  for (const call of answers.flatMap((a) => a.calls.filter((c) => !c.error && c.refused.length))) {
    for (const reason of call.refused) {
      const shape = shapeOf(reason);
      const seen = counts.get(shape) ?? { asks: 0, share: 0, example: reason };
      seen.asks += 1;
      seen.share += 1 / call.refused.length;
      counts.set(shape, seen);
    }
  }
  for (const [shape, { asks, share, example }] of [...counts].sort((a, b) => b[1].asks - a[1].asks))
    lines.push(
      `${String(asks).padStart(4)} asks (${fixed(share)} shared)  ${shape}\n        e.g. ${example}`,
    );
  return lines.join('\n');
}

it.skipIf(!PLANS || !OUT)(
  'measures asks, time and tokens of the coach on a fixed set',
  async () => {
    const answers: Answer[] = [];
    const saved: Saved[] = JSON.parse(readFileSync(PLANS, 'utf8'));
    const tooLittle = (request: NextRequest) => (answer: unknown) => {
      const problems: unknown = typeof waiving === 'function' ? waiving(request, answer) : null;
      return Array.isArray(problems) ? problems.length > 0 : null;
    };
    type Unit = (level: string | undefined) => Promise<void>;
    const units: Unit[] = [
      ...Array.from({ length: EVAL_RUNS }, (_, run) =>
        [...REQUESTS].map(([name, request]): Unit => async (level) => {
          const looked = await measured('review', 'eval', name, run, level, (model) =>
            writeReview(model, { month: request.month, before: request.before }),
          );
          answers.push(looked.record);
          if (!looked.answer) return;
          const review = looked.answer;
          const planned = { ...request, review: lookedBack(review) };
          const next = await measured(
            'plan',
            'eval',
            name,
            run,
            level,
            (model) => writeNext(model, planned),
            tooLittle(planned),
          );
          next.record.failed = Object.entries(checksOf(request)).flatMap(([check, grade]) => {
            const { pass, reason } = grade({ review, next: next.answer });
            return pass ? [] : [`${check}: ${reason}`];
          });
          answers.push(next.record);
        }),
      ).flat(),
      ...saved.map(({ name, reviewOn, training, before }): Unit => async (level) => {
        const month = digest(training, reviewOn);
        const looked = await measured('review', 'month', name, 0, level, (model) =>
          writeReview(model, { month, before }),
        );
        answers.push(looked.record);
      }),
      ...Array.from({ length: RUNS }, (_, run) =>
        saved.map(
          ({ name, reviewOn, training, profile, before, review }): Unit =>
            async (level) => {
              const request = {
                month: digest(training, reviewOn),
                profile,
                review: lookedBack(review),
                before,
              };
              const next = await measured(
                'plan',
                'plans',
                name,
                run,
                level,
                (model) => writeNext(model, request),
                tooLittle(request),
              );
              answers.push(next.record);
            },
        ),
      ).flat(),
    ];
    const save = () => {
      const efforts = [...new Set(answers.map(({ effort }) => effort))];
      writeFileSync(`${OUT}/asks.json`, JSON.stringify(answers, null, 1));
      writeFileSync(
        `${OUT}/summary.txt`,
        [
          `${answers.length} answers`,
          levelTable(answers),
          ...efforts.map((effort) =>
            detail(
              effort,
              answers.filter((a) => a.effort === effort),
            ),
          ),
        ].join('\n'),
      );
    };
    const levels = LEVELS.length ? LEVELS : [undefined];
    await pool(
      units.map((unit, i) => async () => {
        for (const level of rotated(levels, i)) await unit(level);
        save();
      }),
    );
    save();
  },
  7_200_000,
);
