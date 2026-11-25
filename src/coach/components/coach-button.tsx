import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useAccount } from '@/account/account-live';
import { useCoachEntry, useKeptReport } from '@/coach/coach-live';
import { useColors } from '@/components/colors';
import { IconButton } from '@/components/icon-button';
import { ArmFigure } from '@/components/illustrations';
import { light } from '@/theme';

const SHOWN_MS = 5000;

const styles = StyleSheet.create({
  box: { width: 38, height: 36, paddingHorizontal: 5, paddingVertical: 4 },
  dot: {
    position: 'absolute',
    left: 23,
    top: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  tip: {
    position: 'absolute',
    top: '100%',
    right: 0,
    width: 220,
    alignItems: 'flex-end',
    zIndex: 1,
  },
  caret: {
    width: 0,
    height: 0,
    marginRight: 18,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  bubble: { height: 32, paddingHorizontal: 10, borderRadius: 4, justifyContent: 'center' },
});

const TIPS = {
  review: 'Your review is ready',
  plan: 'Your challenges are ready',
  month: 'Your month is ready',
};

function Tip({ text }: { text: string }) {
  const colors = useColors();
  const paper = colors === light;
  const fill = paper ? colors.chalk : colors.edge;
  const opacity = useSharedValue(0);
  const fading = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View
      aria-hidden
      pointerEvents="none"
      onLayout={() => opacity.set(withSequence(withTiming(1), withDelay(SHOWN_MS, withTiming(0))))}
      style={[styles.tip, fading]}
    >
      <View style={[styles.caret, { borderBottomColor: fill }]} />
      <View style={[styles.bubble, { backgroundColor: fill }]}>
        <Text
          numberOfLines={1}
          className="font-sans text-sm"
          style={{ color: paper ? colors.ground : colors.chalk }}
        >
          {text}
        </Text>
      </View>
    </Animated.View>
  );
}

export function CoachButton({ edge = false }: { edge?: boolean }) {
  const { account, paid } = useAccount();
  const kept = useKeptReport();
  const news = paid && !account.signedOut ? kept?.news : null;
  const ready = useCoachEntry().kind === 'ready';
  const tip = news ? TIPS[news] : ready ? TIPS.month : null;
  const router = useRouter();
  const colors = useColors();
  return (
    <View>
      <IconButton
        label={tip ? `Coach: ${tip.toLowerCase()}` : 'Coach'}
        onPress={() =>
          router.push(ready && !news ? { pathname: '/coach', params: { write: 'yes' } } : '/coach')
        }
        edge={edge}
        figure={
          <View style={styles.box}>
            <ArmFigure size={28} weight={1.7} />
            {tip && (
              <View
                style={[styles.dot, { backgroundColor: colors.accent, borderColor: colors.ground }]}
              />
            )}
          </View>
        }
      />
      {tip && <Tip key={tip} text={tip} />}
    </View>
  );
}
