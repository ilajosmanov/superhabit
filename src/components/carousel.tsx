import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from './colors';
import { haptic } from './haptics';
import { PrimaryButton } from './primary-button';
import { GUTTER } from './screen';
import { TextButton } from './text-button';

export type Slide = { visual: ReactNode; title: string; line: string };

type Action = { label: string; onPress: () => void };

const VISUAL_HEIGHT = 300;

const DOT = 7;
const DOT_WIDE = 22;

function Dot({ at, offset, width }: { at: number; offset: SharedValue<number>; width: number }) {
  const colors = useColors();
  const stretched = useAnimatedStyle(() => {
    const near = Math.max(0, 1 - Math.abs(offset.get() / width - at));
    return {
      width: DOT + (DOT_WIDE - DOT) * near,
      backgroundColor: interpolateColor(near, [0, 1], [colors.edge, colors.accent]),
    };
  });
  return <Animated.View style={[styles.dot, stretched]} />;
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', gap: 7, paddingHorizontal: GUTTER },
  dot: { height: DOT, borderRadius: DOT / 2 },
  visual: { height: VISUAL_HEIGHT, alignItems: 'center', justifyContent: 'center' },
});

export function Carousel({
  label,
  slides,
  skip,
  finish,
  second,
  inTab = false,
}: {
  label: string;
  inTab?: boolean;
  slides: readonly Slide[];
  skip: Action;
  finish: Action;
  second?: Action;
}) {
  const { width } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const offset = useSharedValue(0);
  const [page, setPage] = useState(0);
  const below = inTab && Platform.OS !== 'ios' ? 0 : bottom;
  const last = page === slides.length - 1;
  const count = slides.length;
  const show = (next: number) => {
    haptic('select');
    setPage(next);
  };
  const onScroll = useAnimatedScrollHandler<{ page?: number }>((event, context) => {
    offset.set(event.contentOffset.x);
    const at = Math.min(count - 1, Math.max(0, Math.round(event.contentOffset.x / width)));
    if (at === (context.page ?? 0)) return;
    context.page = at;
    scheduleOnRN(show, at);
  });
  const next = () => scroll.current?.scrollTo({ x: (page + 1) * width, animated: true });
  return (
    <View className="flex-1 bg-ground" style={{ paddingTop: top + 20 }}>
      <View className="h-11 flex-row items-center justify-between px-6">
        <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
        {!last && <TextButton label={skip.label} onPress={skip.onPress} edge />}
      </View>
      <Animated.ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        className="flex-1"
      >
        {slides.map((slide, at) => (
          <View
            key={slide.title}
            style={{ width }}
            accessibilityLabel={`${at + 1} of ${slides.length}`}
            className="gap-7 pt-5"
          >
            <View style={styles.visual} importantForAccessibility="no-hide-descendants">
              {slide.visual}
            </View>
            <View className="gap-3 px-6">
              <Text
                accessibilityRole="header"
                maxFontSizeMultiplier={1.3}
                className="font-sans text-4xl font-light leading-tight tracking-tight text-chalk"
              >
                {slide.title}
              </Text>
              <Text className="font-sans text-lg font-light leading-snug text-soft">
                {slide.line}
              </Text>
            </View>
          </View>
        ))}
      </Animated.ScrollView>
      <View style={styles.dots} importantForAccessibility="no-hide-descendants">
        {slides.map((slide, at) => (
          <Dot key={slide.title} at={at} offset={offset} width={width} />
        ))}
      </View>
      <View className="gap-1 px-6 pt-5" style={{ paddingBottom: below + 16 }}>
        <PrimaryButton
          label={last ? finish.label : 'Next'}
          onPress={last ? finish.onPress : next}
        />
        <View className="h-11 items-center justify-center">
          {last && second && <TextButton label={second.label} onPress={second.onPress} />}
        </View>
      </View>
    </View>
  );
}
