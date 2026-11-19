import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

type Intent = 'select' | 'detent' | 'toggle-on' | 'toggle-off' | 'confirm' | 'reject' | 'key';

const ANDROID: Record<Intent, Haptics.AndroidHaptics> = {
  select: Haptics.AndroidHaptics.Segment_Tick,
  detent: Haptics.AndroidHaptics.Segment_Frequent_Tick,
  'toggle-on': Haptics.AndroidHaptics.Toggle_On,
  'toggle-off': Haptics.AndroidHaptics.Toggle_Off,
  confirm: Haptics.AndroidHaptics.Confirm,
  reject: Haptics.AndroidHaptics.Reject,
  key: Haptics.AndroidHaptics.Virtual_Key,
};

const IOS: Record<Intent, () => Promise<void>> = {
  select: Haptics.selectionAsync,
  detent: Haptics.selectionAsync,
  'toggle-on': Haptics.selectionAsync,
  'toggle-off': Haptics.selectionAsync,
  confirm: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  reject: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  key: Haptics.selectionAsync,
};

export function haptic(intent: Intent) {
  const played =
    Platform.OS === 'android' ? Haptics.performAndroidHapticsAsync(ANDROID[intent]) : IOS[intent]();
  played.catch(() => {});
}
