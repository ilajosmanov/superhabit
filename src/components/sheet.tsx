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

/** Closes the sheet with its slide; resolves once it is gone, so the caller can unmount it then. */
export type SheetHandle = { hide: () => Promise<void> };

/** M3's drag handle row over the sheet's content, in dp. */
const HANDLE = 48;

/**
 * Material's sheet (the iOS file holds iOS's), opened at its content height, with scrolling only when it outgrows the window.
 * The `footer` stays under the scroll. A sheet you type in passes `pinFooter`: its footer ends the scroll
 * until true lifts it out, so the content scrolls under it and the keyboard can't cover it.
 */
export function Sheet({
  open,
  onDismiss,
  children,
  footer,
  pinFooter,
  ref,
}: {
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** For a sheet you type in: pass it (false too) and true lifts the footer above the keyboard. */
  pinFooter?: boolean;
  /** For a sheet its owner closes itself (not a dismissal): `hide()` slides it away first. */
  ref?: Ref<SheetHandle>;
}) {
  const colors = useColors();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // shortcut: capped below the drag handle and above the system bars, not the keyboard (Reanimated's
  // keyboard height doesn't reach the sheet's window), so a typed number hides what's under it until
  // the keyboard's ✓; pass pinFooter for a sheet whose typing needs its footer.
  // A tall sheet stops 8 dp under the status bar. M3 pads a sheet by how far it reaches into the status
  // bar, and that padding makes it taller, so a top landing on the bar (a pixel of rounding is enough)
  // creeps up to full screen (measured on the S25, 2026-11-18).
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
          // React Native's ScrollView, not Compose's: a drag that starts on a Pressable belongs to
          // React Native, so only its ScrollView can scroll then and hand the pull-down past the top to
          // the sheet (expo/ui relays its nested scroll). Capped to the room left, it scrolls.
          <RNHostView matchContents={{ vertical: true }}>
            {/* The footer stays under the scroll, which shrinks to leave it room. */}
            <View style={{ maxHeight: room }}>
              <ScrollView
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                style={{ flexGrow: 0, flexShrink: 1 }}
              >
                <View className="gap-6 px-6 pb-4 pt-2">{children}</View>
              </ScrollView>
              {footer && <View className="px-6 pb-4 pt-2">{footer}</View>}
            </View>
          </RNHostView>
        ) : (
          // A sheet you type in keeps one tree whether pinned or not (a remount drops the field's
          // focus). The native scroll viewport follows the sheet window, including its keyboard insets;
          // a content-sized RN ScrollView measures against the activity's full height instead.
          <Column>
            {/* Compose's weight always fills, so pinning stretches the sheet to full height. Unpinned,
                  the footer stays in the scroll: a sibling under tall content would be measured out. */}
            <Column modifiers={pinned ? [weight(1), verticalScroll()] : [verticalScroll()]}>
              <RNHostView matchContents={{ vertical: true }}>
                {/* style, not className: a swapped class remounts the view and drops the field's focus. */}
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
