import { captureException, logger } from '@sentry/react-native';

type Details = Record<string, string | number | boolean | null | undefined>;

function thrown(error: unknown): { error_type?: string; error_message?: string } {
  if (error === undefined) return {};
  if (error instanceof Error) return { error_type: error.name, error_message: error.message };
  if (typeof error === 'string') return { error_type: 'string', error_message: error };
  return { error_type: typeof error, error_message: JSON.stringify(error) };
}

function written(area: string, what: string, error: unknown, details: Details) {
  const cause = thrown(error);
  const why = cause.error_type ? `: ${cause.error_type}: ${cause.error_message}` : '';
  const more = Object.keys(details).length > 0 ? ` ${JSON.stringify(details)}` : '';
  return {
    message: `[${area}] ${what}`,
    line: `[${area}] ${what}${why}${more}`,
    facts: { area, ...cause, ...details },
  };
}

export function warn(area: string, what: string, error?: unknown, details: Details = {}) {
  const { message, line, facts } = written(area, what, error, details);
  console.warn(line);
  logger.warn(message, facts);
}

export function fail(area: string, what: string, error: unknown, details: Details = {}) {
  const { message, line, facts } = written(area, what, error, details);
  console.error(line);
  logger.error(message, facts);
  captureException(error, { tags: { area }, extra: { what, ...details } });
}
