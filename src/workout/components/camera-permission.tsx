import type { AndroidSymbol } from 'expo-symbols';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from 'i18next';

import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { CameraScene } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { dark as colors } from '@/theme';

const FACTS = [
  ['accessibility_new', 'workout:camera.factJoints'],
  ['lock', 'workout:camera.factPhone'],
  ['mic_off', 'workout:camera.factMic'],
] as const satisfies readonly [AndroidSymbol, string][];

const STEPS = [
  'workout:camera.stepPermissions',
  'workout:camera.stepCamera',
  'workout:camera.stepWhileUsing',
] as const;

export function CameraPermission({
  canAsk,
  onAsk,
  onLeave,
}: {
  canAsk: boolean;
  onAsk: () => void;
  onLeave: () => void;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <View
      className="flex-1 bg-ground px-4"
      style={{ paddingTop: top + 12, paddingBottom: bottom + 24 }}
    >
      <View className="h-11 flex-row items-center">
        <IconButton icon="close" label={t('workout:camera.back')} onPress={onLeave} />
      </View>
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerClassName="pt-5 pb-6"
      >
        <CameraScene width={width - 32} off={!canAsk} />
        <View className="mt-9 gap-6 px-2">
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.3}
            className="font-sans text-5xl font-extralight tracking-tighter text-chalk"
          >
            {canAsk ? t('workout:camera.referee') : t('workout:camera.off')}
          </Text>
          {canAsk ? (
            <View className="gap-4.5">
              {FACTS.map(([icon, text]) => (
                <View key={icon} className="flex-row items-start gap-3.5">
                  <Icon name={icon} size={22} color={colors.chalk} />
                  <Text className="flex-1 font-sans text-lg leading-snug text-soft">{t(text)}</Text>
                </View>
              ))}
            </View>
          ) : (
            <>
              <Text className="font-sans text-lg leading-snug text-soft">
                {t('workout:camera.offText')}
              </Text>
              <View className="gap-3">
                {STEPS.map((step, i) => (
                  <View key={step} className="flex-row gap-3">
                    <Text className="w-5 pt-0.5 font-label text-xs text-muted">{`0${i + 1}`}</Text>
                    <Text className="flex-1 font-sans text-base text-soft">{t(step)}</Text>
                  </View>
                ))}
              </View>
            </>
          )}
        </View>
      </ScrollView>
      <View className="gap-3.5 pt-4">
        <PrimaryButton
          onPress={onAsk}
          label={canAsk ? t('workout:camera.allow') : t('workout:camera.openSettings')}
        />
        <Text className="text-center font-sans text-sm text-muted">
          {canAsk ? t('workout:camera.asksNext') : t('workout:camera.comeBack')}
        </Text>
      </View>
    </View>
  );
}
