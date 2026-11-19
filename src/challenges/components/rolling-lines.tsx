import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

const HOLD = 10;
const SWAP = 0.45;
const RISE = 14;

const TEXT = 'text-center font-sans text-base leading-normal text-soft';

function turnOf(count: number) {
  const loop = count * HOLD;
  const swap = SWAP / loop;
  const turn = HOLD / loop;
  const shown = { opacity: 1, transform: [{ translateY: 0 }] };
  const gone = { opacity: 0, transform: [{ translateY: -RISE }] };
  return Object.fromEntries([
    [0, { opacity: 0, transform: [{ translateY: RISE }] }],
    [swap, shown],
    [turn, shown],
    [turn + swap, gone],
    [1, gone],
  ]);
}

export function RollingLines({ lines }: { lines: readonly string[] }) {
  const still = useReducedMotion();
  const focused = useIsFocused();
  const [first] = useState(() => Math.floor(Math.random() * lines.length));
  const loop = lines.length * HOLD;
  const keyframes = turnOf(lines.length);
  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a));
  return (
    <View accessible accessibilityLabel={lines[first]} className="w-full">
      <Text className={TEXT} style={{ opacity: 0 }}>
        {longest}
      </Text>
      {lines.map((line, i) => {
        const order = (i - first + lines.length) % lines.length;
        return (
          <Animated.View
            key={line}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              ...(still
                ? { opacity: order === 0 ? 1 : 0 }
                : {
                    animationName: keyframes,
                    animationDuration: `${loop}s`,
                    animationDelay: `${order * HOLD - SWAP}s`,
                    animationFillMode: 'backwards',
                    animationIterationCount: 'infinite',
                    animationTimingFunction: 'ease-in-out',
                    animationPlayState: focused ? 'running' : 'paused',
                  }),
            }}
          >
            <Text className={TEXT}>{line}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}
