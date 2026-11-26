import * as Sentry from '@sentry/react-native';

export type PaywallFrom = 'arenas' | 'builder' | 'coach' | 'freezes' | 'profile' | 'switch';

export type Usage =
  | { name: 'first_launch' }
  | { name: 'workout_started'; challenge: boolean }
  | { name: 'workout_finished'; minutes: number; sets: number }
  | { name: 'consent_answered'; granted: boolean }
  | { name: 'paywall_shown'; from: PaywallFrom };

export function report({ name, ...attributes }: Usage) {
  Sentry.logger.info(name, attributes);
}

export function identify({ id, first }: { id: string; first: boolean }) {
  Sentry.setUser({ id });
  if (!first) return;
  report({ name: 'first_launch' });
  void Sentry.flush();
}

export function reportForeground(ms: number) {
  Sentry.metrics.distribution('foreground_time', ms, { unit: 'millisecond' });
  void Sentry.flush();
}

export const pauseReplay = () => Sentry.getReplay()?.pause();
export const resumeReplay = () => Sentry.getReplay()?.resume();
