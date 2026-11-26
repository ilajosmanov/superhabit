import { createOpenAI } from '@ai-sdk/openai';
import * as Sentry from '@sentry/cloudflare';
import {
  generateText,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  TypeValidationError,
  type LanguageModel,
  type ModelMessage,
} from 'ai';
import { z } from 'zod';

import {
  NEXT_INSTRUCTIONS,
  REVIEW_INSTRUCTIONS,
  told,
  toldReview,
  type NextRequest,
  type ReviewRequest,
} from './prompt';
import { tooLittle, tooMuch } from './rules';
import { recited, reviewProblems } from './texts';
import { nextOf } from '@/coach/next';
import { WRITING_TIMEOUT } from '@/coach/report';
import { reviewOf } from '@/coach/review';

const GATEWAY = 'https://opencode.ai/inference/openai/v1';
const MODEL = 'gpt-6-luna';
const ATTEMPTS = 3;
const MAX_OUTPUT_TOKENS = 3000;
const ROOM_MS = 30_000;
const TIMEOUT_MS = (WRITING_TIMEOUT - ROOM_MS) / ATTEMPTS;
export const WRITING_MS = ATTEMPTS * TIMEOUT_MS + ROOM_MS;

export const coachModel = (apiKey: string, fetch?: typeof globalThis.fetch) =>
  createOpenAI({ baseURL: GATEWAY, apiKey, fetch }).responses(MODEL);

const issuesOf = (error: NoObjectGeneratedError | NoOutputGeneratedError) =>
  TypeValidationError.isInstance(error.cause) && error.cause.cause instanceof z.ZodError
    ? error.cause.cause.issues.map(({ message }) => message)
    : [error.message];

const refusal = (issues: string[]): ModelMessage => ({
  role: 'user',
  content: `Your last answer was refused, so write it again without these problems:\n- ${issues.join('\n- ')}`,
});

const refusing =
  <T>(problems: (answer: T) => string[]) =>
  (answer: T, context: z.RefinementCtx) => {
    for (const message of problems(answer)) context.addIssue({ code: 'custom', message });
  };

async function ask<T>(
  model: LanguageModel,
  system: string,
  request: object,
  schema: z.ZodType<T>,
  wishes: (answer: T) => string[] = () => [],
): Promise<T | null> {
  let refused: ModelMessage[] = [];
  let kept: T | null = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const { output } = await generateText({
        model,
        output: Output.object({ schema }),
        system,
        messages: [{ role: 'user', content: JSON.stringify(request) }, ...refused],
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        timeout: TIMEOUT_MS,
        providerOptions: { openai: { reasoningEffort: 'low', reasoningSummary: null } },
      });
      const more = attempt < ATTEMPTS ? wishes(output) : [];
      if (more.length === 0) return output;
      kept = output;
      refused = [refusal(more)];
    } catch (error) {
      const refusedAnswer =
        NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error);
      if (!refusedAnswer && kept === null) throw error;
      Sentry.captureException(error, { tags: { 'coach.attempt': attempt } });
      if (!refusedAnswer) return kept;
      refused = [refusal(issuesOf(error))];
    }
  }
  return kept;
}

export const writeReview = (model: LanguageModel, request: ReviewRequest) =>
  ask(
    model,
    REVIEW_INSTRUCTIONS,
    toldReview(request),
    reviewOf(request.month).superRefine(refusing(reviewProblems)),
    recited,
  );

export const writeNext = (model: LanguageModel, request: NextRequest) =>
  ask(
    model,
    NEXT_INSTRUCTIONS,
    told(request),
    nextOf(request.month, request.profile).superRefine(refusing((next) => tooMuch(request, next))),
    (next) => tooLittle(request, next),
  );
