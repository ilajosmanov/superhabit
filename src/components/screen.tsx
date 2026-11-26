import { useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Colors } from '@/theme';

import { useColors } from './colors';

export const pushedHeader = (colors: Colors) =>
  ({
    headerShown: true,
    title: '',
    headerTintColor: colors.chalk,
    headerStyle: { backgroundColor: colors.ground },
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal',
  }) as const;

export const GUTTER = 24;

export function Screen({
  label,
  action,
  title,
  intro,
  header,
  footer,
  refresh,
  pin,
  scroll,
  children,
}: {
  label?: string;
  action?: ReactNode;
  title?: string;
  intro?: string;
  header?: ReactNode;
  footer?: ReactNode;
  refresh?: { refreshing: boolean; onRefresh: () => void };
  pin?: number;
  scroll?: RefObject<ScrollViewInstance | null>;
  children?: ReactNode;
}) {
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const overTabs = label && Platform.OS === 'ios' ? bottom : 0;
  const frame = useRef<ViewInstance>(null);
  const [above, setAbove] = useState(0);
  return (
    <View
      ref={frame}
      onLayout={() => frame.current?.measureInWindow((_x, y) => setAbove(y))}
      className={`flex-1 bg-ground ${label ? 'border-b border-line' : ''}`}
    >
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={above} className="flex-1">
        {label && (
          <View className="px-6" style={{ paddingTop: top + 20 }}>
            <View className="h-11 flex-row items-center justify-between border-b border-line">
              <Text className="font-label text-xs tracking-widest text-muted">{label}</Text>
              {action}
            </View>
          </View>
        )}

        {header && <View className="px-6 pb-4 pt-2">{header}</View>}

        <ScrollView
          ref={scroll}
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="automatic"
          stickyHeaderIndices={pin === undefined ? undefined : [(title ? 1 : 0) + pin]}
          contentContainerClassName="gap-8 px-6 pb-8"
          contentContainerStyle={{ paddingTop: label || header ? 32 : 8 }}
          refreshControl={
            refresh && (
              <RefreshControl
                {...refresh}
                colors={[colors.chalk]}
                progressBackgroundColor={colors.surface}
              />
            )
          }
        >
          {title && (
            <View className="gap-3">
              <Text
                accessibilityRole="header"
                maxFontSizeMultiplier={1.3}
                className="font-sans text-5xl font-extralight leading-tight tracking-tighter text-chalk"
              >
                {title}
              </Text>
              {intro && (
                <Text className="font-sans text-base leading-normal text-soft">{intro}</Text>
              )}
            </View>
          )}

          {children}
        </ScrollView>

        {footer && (
          <View className="px-6 pt-4" style={{ paddingBottom: (label ? overTabs : bottom) + 16 }}>
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
