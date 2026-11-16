import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import Animated, { useAnimatedScrollHandler } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/components/haptics';

const GAP = 12;

/**
 * Cards of one width in a row that runs to the screen edges and snaps card by card, with a tick
 * each time the next card takes the slot, mid-swipe, like a picker. Children set their own `itemWidth`.
 */
export function SwipeRow({ itemWidth, children }: { itemWidth: number; children: ReactNode }) {
  const onScroll = useAnimatedScrollHandler<{ page?: number }>((event, context) => {
    const page = Math.round(event.contentOffset.x / (itemWidth + GAP));
    if (page === (context.page ?? 0)) return;
    context.page = page;
    scheduleOnRN(haptic, 'select');
  });
  return (
    <Animated.ScrollView
      horizontal
      // Android builds every card's views with its tab: 29 joined cards made each switch to Challenges
      // take ~230 ms on an S25, ~60 ms with the cards off screen left out. iOS wasn't measured.
      removeClippedSubviews={Platform.OS === 'android'}
      snapToInterval={itemWidth + GAP}
      decelerationRate="fast"
      scrollEventThrottle={16}
      onScroll={onScroll}
      showsHorizontalScrollIndicator={false}
      className="-mx-6"
      contentContainerClassName="gap-3 px-6"
    >
      {children}
    </Animated.ScrollView>
  );
}
