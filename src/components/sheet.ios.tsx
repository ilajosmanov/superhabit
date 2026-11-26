import {
  BottomSheet,
  BottomSheetScrollView,
  type BottomSheetMethods,
} from '@expo/ui/community/bottom-sheet';
import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from './colors';

export type SheetHandle = { hide: () => Promise<void> };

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
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const pinned = pinFooter === true && footer !== undefined;
  const room = height - top - bottom - 56;
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const sheet = useRef<BottomSheetMethods>(null);
  const hidden = useRef<(() => void) | null>(null);
  useImperativeHandle(ref, () => ({
    hide: () =>
      new Promise<void>((resolve) => {
        hidden.current = resolve;
        sheet.current?.close();
      }),
  }));
  if (!shown) return null;
  return (
    <BottomSheet
      ref={sheet}
      index={open ? 0 : -1}
      snapPoints={pinned ? ['100%'] : undefined}
      onClose={() => {
        setShown(false);
        const hide = hidden.current;
        hidden.current = null;
        if (hide) hide();
        else if (open) onDismiss();
      }}
      enableDynamicSizing
      enablePanDownToClose
      backgroundStyle={{ backgroundColor: colors.surface }}
    >
      {pinFooter === undefined ? (
        <View style={{ maxHeight: room }}>
          {scroll ? (
            <BottomSheetScrollView
              style={{ flexGrow: 0, flexShrink: 1 }}
              contentContainerClassName="gap-6 px-6 pb-4 pt-2"
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
            >
              {children}
            </BottomSheetScrollView>
          ) : (
            children
          )}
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
