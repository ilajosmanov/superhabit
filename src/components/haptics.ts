import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * What a haptic means, for controls we draw ourselves and for the Material controls, which play none.
 * iOS's own switches, sliders and pickers play theirs: never add one to them.
 */
type Intent = 'select' | 'detent' | 'toggle-on' | 'toggle-off' | 'confirm' | 'reject' | 'key';

// Android's view feedback follows the user's touch-feedback setting (the vibrator would not).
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
  // A haptic is optional: below Android 14 most kinds don't exist, and expo-haptics rejects instead of skipping.
  played.catch(() => {});
}
