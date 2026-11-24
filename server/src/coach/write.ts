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
  type NextRequest,
  type ReviewRequest,
} from './prompt';
import { nextProblems, reviewProblems } from './rules';
import { nextOf } from '@/coach/next';
import { reviewOf } from '@/coach/review';

const GATEWAY = 'https://opencode.ai/inference/openai/v1';
const MODEL = 'gpt-6-luna';
const ATTEMPTS = 2;
const MAX_OUTPUT_TOKENS = 3000;
const TIMEOUT_MS = 30_000;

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
): Promise<T | null> {
  let refused: ModelMessage[] = [];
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
      return output;
    } catch (error) {
      if (!NoObjectGeneratedError.isInstance(error) && !NoOutputGeneratedError.isInstance(error))
        throw error;
      Sentry.captureException(error, { tags: { 'coach.attempt': attempt } });
      refused = [refusal(issuesOf(error))];
    }
  }
  return null;
}

export const writeReview = (model: LanguageModel, request: ReviewRequest) =>
  ask(
    model,
    REVIEW_INSTRUCTIONS,
    request,
    reviewOf(request.month).superRefine(refusing(reviewProblems)),
  );

export const writeNext = (model: LanguageModel, request: NextRequest) =>
  ask(
    model,
    NEXT_INSTRUCTIONS,
    request,
    nextOf(request.month, request.profile).superRefine(
      refusing((next) => nextProblems(request, next)),
    ),
  );
