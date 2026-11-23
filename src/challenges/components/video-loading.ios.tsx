import { Host, ProgressView } from '@expo/ui/swift-ui';
import { tint } from '@expo/ui/swift-ui/modifiers';
import { StyleSheet } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { t } from 'i18next';

const ON_VIDEO = 'rgba(255,255,255,0.85)';
const SPINNER_AFTER_MS = 300;

export function VideoLoading() {
  return (
    <Animated.View
      entering={FadeIn.delay(SPINNER_AFTER_MS)}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.center]}
      accessibilityLabel={t('challenges:misc.loadingVideo')}
    >
      <Host matchContents>
        <ProgressView modifiers={[tint(ON_VIDEO)]} />
      </Host>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
