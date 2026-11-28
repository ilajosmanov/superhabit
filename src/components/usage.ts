import * as Sentry from '@sentry/react-native';
import { robotSignals, type RobotSignals } from 'reprepgo-test-lab';

export type PaywallFrom = 'arenas' | 'builder' | 'coach' | 'freezes' | 'profile' | 'switch';

export type Usage =
  | ({ name: 'first_launch' } & RobotFacts)
  | { name: 'workout_started'; challenge: boolean }
  | { name: 'workout_finished'; minutes: number; sets: number }
  | { name: 'consent_answered'; granted: boolean }
  | { name: 'paywall_shown'; from: PaywallFrom };

type RobotFacts = { [fact in `robot_${keyof RobotSignals}`]?: string };

const STORES: Record<string, string> = {
  'com.android.vending': 'play',
  'com.android.shell': 'shell',
  'com.google.android.packageinstaller': 'package installer',
  'com.android.packageinstaller': 'package installer',
};

const source = (app: string | null) => (app ? (STORES[app] ?? 'other') : 'none');

// shortcut: first_launch reports where Play's install came from, to confirm the robot rule keeps matching Play's pre-launch robots; drop it once it has held for a few uploads
function robotFacts(): RobotFacts {
  const signals = robotSignals();
  if (!signals) return {};
  return { robot_installer: source(signals.installer), robot_initiator: source(signals.initiator) };
}

export function report({ name, ...attributes }: Usage) {
  Sentry.logger.info(name, attributes);
}

export function identify({ id, first }: { id: string; first: boolean }) {
  Sentry.setUser({ id });
  if (!first) return;
  report({ name: 'first_launch', ...robotFacts() });
  void Sentry.flush();
}

export function reportForeground(ms: number) {
  Sentry.metrics.distribution('foreground_time', ms, { unit: 'millisecond' });
  void Sentry.flush();
}

export const pauseReplay = () => Sentry.getReplay()?.pause();
export const resumeReplay = () => Sentry.getReplay()?.resume();
