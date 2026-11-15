import * as Sentry from '@sentry/react-native';

/** Every way in, sent as the `feedback.source` tag. */
export type FeedbackSource = 'workout' | 'profile' | 'catalog' | 'crash';

/** What Send sends: built by the caller, which knows its own questions. */
export type Feedback = {
  source: FeedbackSource;
  message: string;
  /** More tags, searchable in Sentry. */
  tags?: Record<string, string>;
  /** Shown on the event, not searchable. */
  details?: Record<string, string>;
  /** Linked to the last error report: what you were doing when it broke. */
  afterError?: boolean;
};

/** Only an explicit Send reaches here. Native Sentry queues delivery; JS can only detect capture failures. */
export function sendFeedback(feedback: Feedback): boolean {
  // Dev builds init Sentry disabled: the client exists and drops every event without a word.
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
      // Not `contexts.feedback`: Sentry writes its own there, and its own wins.
      feedback.details ? { captureContext: { contexts: { details: feedback.details } } } : {},
    );
    return true;
  } catch {
    return false;
  }
}
