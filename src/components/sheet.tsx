import {
  Column,
  Host,
  ModalBottomSheet,
  RNHostView,
  type ModalBottomSheetRef,
} from '@expo/ui/jetpack-compose';
import { verticalScroll, weight } from '@expo/ui/jetpack-compose/modifiers';
import { useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from './colors';

export type SheetHandle = { hide: () => Promise<void> };

const HANDLE = 48;

function OwnWindow({ children }: { children: ReactNode }) {
  return <ScrollView.Context.Provider value={null}>{children}</ScrollView.Context.Provider>;
}

export function Sheet({
  open,
  onDismiss,
  children,
  footer,
  pinFooter,
  scroll = true,
  ref,
}: {
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
  footer?: ReactNode;
  pinFooter?: boolean;
  scroll?: boolean;
  ref?: Ref<SheetHandle>;
}) {
  const colors = useColors();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // shortcut: capped below the drag handle and above the system bars, not the keyboard (Reanimated's
  // keyboard height doesn't reach the sheet's window), so a typed number hides what's under it until
  // the keyboard's ✓; pass pinFooter for a sheet whose typing needs its footer.
  const room = window.height - insets.top - insets.bottom - HANDLE - 8;
  const pinned = pinFooter === true && footer !== undefined;
  const sheet = useRef<ModalBottomSheetRef>(null);
  useImperativeHandle(ref, () => ({ hide: () => sheet.current?.hide() ?? Promise.resolve() }));
  if (!open) return null;
  return (
    <Host style={StyleSheet.absoluteFill} pointerEvents="none">
      <ModalBottomSheet
        ref={sheet}
        onDismissRequest={onDismiss}
        skipPartiallyExpanded
        containerColor={colors.surface}
        contentColor={colors.chalk}
      >
        {pinFooter === undefined ? (
          <RNHostView matchContents={{ vertical: true }}>
            <View style={{ maxHeight: room }}>
              {scroll ? (
                <ScrollView
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  style={{ flexGrow: 0, flexShrink: 1 }}
                >
                  <View className="gap-6 px-6 pb-4 pt-2">{children}</View>
                </ScrollView>
              ) : (
                <OwnWindow>{children}</OwnWindow>
              )}
              {footer && <View className="px-6 pb-4 pt-2">{footer}</View>}
            </View>
          </RNHostView>
        ) : (
          <Column>
            <Column modifiers={pinned ? [weight(1), verticalScroll()] : [verticalScroll()]}>
              <RNHostView matchContents={{ vertical: true }}>
                <View className="gap-6 px-6 pt-2" style={{ paddingBottom: pinned ? 0 : 16 }}>
                  {children}
                  {!pinned && footer}
                </View>
              </RNHostView>
            </Column>
            {pinned && (
              <RNHostView matchContents={{ vertical: true }}>
                <View className="px-6 pb-4 pt-6">{footer}</View>
              </RNHostView>
            )}
          </Column>
        )}
      </ModalBottomSheet>
    </Host>
  );
}
