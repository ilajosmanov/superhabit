import { BottomSheet, BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from './colors';

/**
 * iOS's sheet, opened at its content height, with scrolling only when it outgrows the window. The
 * `footer` stays under the scroll, as Android's. A sheet you type in passes `pinFooter`: its footer ends
 * the scroll until true lifts it out and opens the sheet full height, so the system's keyboard avoidance
 * keeps the footer in view.
 */
export function Sheet({
  open,
  onDismiss,
  children,
  footer,
  pinFooter,
}: {
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** For a sheet you type in: pass it (false too) and true lifts the footer above the keyboard. */
  pinFooter?: boolean;
}) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const pinned = pinFooter === true && footer !== undefined;
  const room = height - top - bottom - 56;
  // Mounted from opening until its close animation ends, as Android's is only while open: a closed native
  // sheet behind every card would cost for nothing.
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  if (!shown) return null;
  return (
    <BottomSheet
      index={open ? 0 : -1}
      // A full-height detent: fitted to its content, the sheet has no room left for a footer under the scroll.
      snapPoints={pinned ? ['100%'] : undefined}
      // Fires after any close; only one you made while it was open is a dismissal, as on Android.
      onClose={() => {
        setShown(false);
        if (open) onDismiss();
      }}
      enableDynamicSizing
      enablePanDownToClose
      backgroundStyle={{ backgroundColor: colors.surface }}
    >
      {pinFooter === undefined ? (
        // Room left by the native handle and system bars; the footer stays under the scroll, which shrinks
        // for it, and short sheets keep their intrinsic height.
        <View style={{ maxHeight: room }}>
          <BottomSheetScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerClassName="gap-6 px-6 pb-4 pt-2"
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            {children}
          </BottomSheetScrollView>
          {footer && <View className="px-6 pb-4 pt-2">{footer}</View>}
        </View>
      ) : (
        <>
          <BottomSheetScrollView
            style={pinned ? { flex: 1 } : { flexGrow: 0, maxHeight: room }}
            contentContainerClassName="gap-6 px-6 pt-2"
            contentContainerStyle={{ paddingBottom: pinned ? 0 : 16 }}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            {children}
            {!pinned && footer}
          </BottomSheetScrollView>
          {pinned && <View className="px-6 pb-4 pt-6">{footer}</View>}
        </>
      )}
    </BottomSheet>
  );
}
