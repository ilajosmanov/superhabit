import * as Sentry from '@sentry/react-native';

export type FeedbackSource = 'workout' | 'profile' | 'catalog' | 'crash';

export type Feedback = {
  source: FeedbackSource;
  message: string;
  tags?: Record<string, string>;
  details?: Record<string, string>;
  afterError?: boolean;
};

export function sendFeedback(feedback: Feedback): boolean {
  const client = Sentry.getClient();
  if (!client || client.getOptions().enabled === false) return false;
  try {
    Sentry.captureFeedback(
      {
        message: feedback.message,
        tags: { 'feedback.source': feedback.source, ...feedback.tags },
        // shortcut: an error captured while the crash form is open takes the link; upgrade when
        // wrapExpoRouterErrorBoundary hands us its event id, or misfiled crash feedback shows up.
        ...(feedback.afterError ? { associatedEventId: Sentry.lastEventId() } : {}),
      },
      feedback.details ? { captureContext: { contexts: { details: feedback.details } } } : {},
    );
    return true;
  } catch {
    return false;
  }
}
