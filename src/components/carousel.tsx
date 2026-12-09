import { useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from './colors';
import { haptic } from './haptics';
import { PrimaryButton } from './primary-button';
import { GUTTER } from './screen';
import { TextButton } from './text-button';

export type Slide = { visual: ReactNode; title: string; line: string };

type Action = { label: string; onPress: () => void };

const VISUAL_HEIGHT = 300;

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', gap: 7, paddingHorizontal: GUTTER },
  dot: { height: 7, borderRadius: 4 },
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
  const colors = useColors();
  const { width } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState(0);
  const below = inTab && Platform.OS !== 'ios' ? 0 : bottom;
  const last = page === slides.length - 1;
  const show = (next: number) => {
    if (next === page) return;
    haptic('select');
    setPage(next);
  };
  const next = () => {
    scroll.current?.scrollTo({ x: (page + 1) * width, animated: true });
    show(page + 1);
  };
  return (
    <View className="flex-1 bg-ground" style={{ paddingTop: top + 20 }}>
      <View className="h-11 flex-row items-center justify-between px-6">
        <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
        {!last && <TextButton label={skip.label} onPress={skip.onPress} edge />}
      </View>
      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(event) =>
          show(
            Math.min(
              slides.length - 1,
              Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width)),
            ),
          )
        }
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
      </ScrollView>
      <View style={styles.dots} importantForAccessibility="no-hide-descendants">
        {slides.map((slide, at) => (
          <View
            key={slide.title}
            style={[
              styles.dot,
              {
                width: at === page ? 22 : 7,
                backgroundColor: at === page ? colors.accent : colors.edge,
              },
            ]}
          />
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
