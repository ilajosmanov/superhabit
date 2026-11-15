import {
  captureException,
  Client,
  getCurrentScope,
  setCurrentClient,
  type ClientOptions,
  type Event,
} from '@sentry/core';
import { expect, it, vi } from 'vite-plus/test';

import { sendFeedback } from './feedback';

// The SDK's own capture path (scope merge, event processing) with a transport that keeps what would leave the phone.
vi.mock('@sentry/react-native', () => import('@sentry/core'));

class TestClient extends Client {
  constructor(options: ClientOptions) {
    super(options);
  }
  eventFromException(): PromiseLike<Event> {
    return Promise.resolve({});
  }
  eventFromMessage(): PromiseLike<Event> {
    return Promise.resolve({});
  }
}

let sent: Event[];

function start(enabled: boolean) {
  sent = [];
  const client = new TestClient({
    dsn: 'https://key@o0.ingest.sentry.io/0',
    enabled,
    integrations: [],
    stackParser: () => [],
    transport: () => ({ send: async () => ({}), flush: async () => true }),
  });
  client.on('afterSendEvent', (event) => sent.push(event));
  getCurrentScope().clear();
  setCurrentClient(client);
  client.init();
  return client;
}

it('sends workout details beside Sentry’s own feedback context, with its tags', async () => {
  const client = start(true);
  const ok = sendFeedback({
    source: 'workout',
    message: 'Tracking: Bad',
    tags: { 'feedback.tracking': 'Bad' },
    details: { exercises: 'squat', finished: 'ended early' },
  });
  await client.flush();
  expect(ok).toBe(true);
  expect(sent).toHaveLength(1);
  expect(sent[0].contexts).toMatchObject({
    feedback: { message: 'Tracking: Bad' },
    details: { exercises: 'squat', finished: 'ended early' },
  });
  expect(sent[0].tags).toEqual({ 'feedback.source': 'workout', 'feedback.tracking': 'Bad' });
});

it('links crash feedback, and only crash feedback, to the last error', async () => {
  const client = start(true);
  const error = captureException(new Error('boom'));
  // Processed before the crash screen offers the form.
  await client.flush();
  sendFeedback({ source: 'crash', message: 'I tapped Start', afterError: true });
  sendFeedback({ source: 'profile', message: 'Please add lunges' });
  await client.flush();
  const linked = (message: string) =>
    sent.find((event) => event.contexts?.feedback?.message === message)?.contexts?.feedback;
  expect(sent.map((event) => event.event_id)).toContain(error);
  expect(linked('I tapped Start')).toMatchObject({ associated_event_id: error });
  expect(linked('Please add lunges')?.associated_event_id).toBeUndefined();
});

it('does not thank you in a dev build, where Sentry is initialised disabled', async () => {
  const client = start(false);
  expect(sendFeedback({ source: 'profile', message: 'Please add lunges' })).toBe(false);
  await client.flush();
  expect(sent).toEqual([]);
});
