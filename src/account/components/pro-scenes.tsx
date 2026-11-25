import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';

export type ProScene = 'build' | 'coach' | 'freeze' | 'sync';

function Scene({ label, children }: { label: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className="h-40 overflow-hidden rounded-2xl"
      style={{
        backgroundImage: `radial-gradient(ellipse at 30% 20%, ${colors.surface} 0%, ${colors.ground} 70%)`,
      }}
    >
      {children}
    </View>
  );
}

const LADDER = [12, 14, 16, 18, 20];
const CIRCUIT = [
  { name: 'Push-ups', goal: 'x12' },
  { name: 'Squats', goal: 'x20' },
  { name: 'Plank', goal: '30 s' },
];

function BuildScene() {
  return (
    <Scene label="A circuit you built: push-ups, squats and a plank, three rounds, two more reps each day">
      <View className="absolute inset-x-0 bottom-6 h-px bg-edge" />
      <Text className="absolute top-4 left-5 font-label text-xs tracking-widest text-muted">
        +2 A DAY
      </Text>
      <View className="absolute bottom-6 left-5 flex-row items-end gap-2">
        {LADDER.map((n, i) => (
          <View
            key={n}
            className={`w-4 rounded-t-sm ${i === LADDER.length - 1 ? 'bg-accent' : 'bg-edge'}`}
            style={{ height: n * 4 }}
          />
        ))}
      </View>
      <View
        className="absolute top-3 right-4 w-44 gap-1.5 rounded-xl border border-line bg-surface px-3 py-2.5"
        style={{ transform: [{ rotate: '-3deg' }], boxShadow: '0 6px 18px rgba(0,0,0,0.3)' }}
      >
        <View className="gap-0.5">
          <Text className="font-label text-xs tracking-widest text-soft">3 ROUNDS</Text>
          <Text className="font-sans text-sm text-chalk">Morning circuit</Text>
        </View>
        {CIRCUIT.map(({ name, goal }) => (
          <View key={name} className="flex-row justify-between border-t border-line pt-0.5">
            <Text className="font-sans text-xs text-chalk">{name}</Text>
            <Text className="font-label text-xs text-soft">{goal}</Text>
          </View>
        ))}
      </View>
    </Scene>
  );
}

const DAYS = [
  'done',
  'done',
  'done',
  'done',
  'done',
  'done',
  'kept',
  'done',
  'done',
  'done',
  'done',
  'done',
  'today',
] as const;

function FreezeScene() {
  const colors = useColors();
  return (
    <Scene label="A streak of 13 days in a row, one missed day kept by a freeze">
      <View className="absolute top-3 left-5 flex-row items-baseline gap-2.5">
        <Text className="font-sans text-6xl font-extralight tracking-tighter text-chalk">13</Text>
        <Text className="font-label text-xs tracking-widest text-muted">DAYS IN A ROW</Text>
      </View>
      <View className="absolute inset-x-5 bottom-5 gap-1.5">
        <View className="flex-row gap-1">
          {DAYS.map((day, i) => (
            <View key={i} className="flex-1 items-center">
              {day === 'kept' && (
                <Text className="w-28 text-center font-label text-xs tracking-widest text-chalk">
                  MISSED · KEPT
                </Text>
              )}
            </View>
          ))}
        </View>
        <View className="flex-row gap-1">
          {DAYS.map((day, i) => (
            <View
              key={i}
              className="h-5 flex-1 items-center justify-center rounded"
              style={{
                backgroundColor: day === 'done' ? colors.accent : 'transparent',
                borderWidth: day === 'done' ? 0 : 1.5,
                borderColor: day === 'kept' ? colors.soft : colors.accent,
              }}
            >
              {day === 'kept' && <Icon name="ac_unit" size={14} color={colors.chalk} />}
            </View>
          ))}
        </View>
      </View>
    </Scene>
  );
}

const TRAINED = [3, 3, 2, 3, 3, 0, 0];

function CoachScene() {
  const colors = useColors();
  return (
    <Scene label="A month looked back on: 14 days trained, none on weekends, and a challenge for the next month">
      <View className="absolute top-3 left-5 flex-row items-baseline gap-2.5">
        <Text className="font-sans text-6xl font-extralight tracking-tighter text-chalk">14</Text>
        <Text className="font-label text-xs tracking-widest text-muted">DAYS</Text>
      </View>
      <View className="absolute bottom-5 left-5 flex-row items-end gap-1.5">
        {TRAINED.map((n, i) => (
          <View
            key={i}
            className="w-3 rounded-t-sm"
            style={{
              height: Math.max(2, n * 12),
              backgroundColor: n > 0 ? colors.accent : colors.line,
            }}
          />
        ))}
      </View>
      <View
        className="absolute right-4 bottom-5 w-40 gap-1 rounded-xl border border-line bg-surface px-3 py-2.5"
        style={{ transform: [{ rotate: '-3deg' }], boxShadow: '0 6px 18px rgba(0,0,0,0.3)' }}
      >
        <Text className="font-label text-xs tracking-widest text-soft">NEXT</Text>
        <Text className="font-sans text-sm text-chalk">Legs that last</Text>
        <Text className="font-label text-xs tracking-widest text-muted">21 DAYS · 4 A WEEK</Text>
      </View>
    </Scene>
  );
}

const WEEKS = [1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 2] as const;

function Phone({ tilt, side }: { tilt: number; side: 'left' | 'right' }) {
  const colors = useColors();
  return (
    <View
      className={`absolute top-5 h-36 w-24 gap-1 rounded-2xl border border-edge bg-ground p-2 pt-3 ${side === 'left' ? 'left-6' : 'right-6'}`}
      style={{ transform: [{ rotate: `${tilt}deg` }] }}
    >
      <Text className="font-label text-xs tracking-widest text-muted">THIS WEEK</Text>
      <Text className="font-sans text-4xl font-extralight tracking-tighter text-chalk">128</Text>
      <Text className="font-label text-xs tracking-widest text-muted">PUSH-UPS</Text>
      <View className="mt-1 flex-row flex-wrap gap-0.5">
        {WEEKS.map((day, i) => (
          <View
            key={i}
            className="h-1.5 rounded-xs"
            style={{
              width: '12%',
              backgroundColor: [colors.line, colors.accent, colors.edge][day],
            }}
          />
        ))}
      </View>
    </View>
  );
}

function SyncScene() {
  const colors = useColors();
  return (
    <Scene label="Two phones showing the same week of push-ups, kept in step">
      <Phone tilt={-4} side="left" />
      <Phone tilt={4} side="right" />
      <View className="absolute inset-x-0 top-5 items-center">
        <Icon name="cloud_sync" size={24} color={colors.accent} />
        <Svg width={120} height={36} viewBox="0 0 120 36" style={{ marginTop: -14 }}>
          <Path
            d="M4 34C30 2 90 2 116 34"
            stroke={colors.accent}
            strokeWidth={1.5}
            strokeDasharray="3 5"
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </View>
    </Scene>
  );
}

export function ProSceneView({ scene }: { scene: ProScene }) {
  if (scene === 'build') return <BuildScene />;
  if (scene === 'coach') return <CoachScene />;
  if (scene === 'freeze') return <FreezeScene />;
  return <SyncScene />;
}
