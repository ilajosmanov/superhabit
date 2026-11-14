import { BottomSheet, BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from './colors';

/**
 * iOS's sheet, opened at its content height, with scrolling only when it outgrows the window. The
 * `footer` ends the scroll; `pinFooter` lifts it out under the scroll and opens the sheet full height, as
 * Android's does, so the system's keyboard avoidance keeps the footer in view.
 */
export function Sheet({
  open,
  onDismiss,
  children,
  footer,
  pinFooter = false,
}: {
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
  footer?: ReactNode;
  pinFooter?: boolean;
}) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const pinned = pinFooter && footer !== undefined;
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
      {/* Leave room for the native handle and system bars; short sheets keep their intrinsic height. */}
      <BottomSheetScrollView
        style={pinned ? { flex: 1 } : { flexGrow: 0, maxHeight: height - top - bottom - 56 }}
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
    </BottomSheet>
  );
}
