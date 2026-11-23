import { Link } from 'expo-router';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import { t } from 'i18next';

import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';
import type { Unavailable } from '@/challenges/library-view';

export function UnavailableCard({ entry, style }: { entry: Unavailable; style?: ViewStyle }) {
  const colors = useColors();
  return (
    <View className="overflow-hidden rounded-3xl border border-line" style={style}>
      <Link
        href={{ pathname: '/challenge/[id]', params: { id: entry.challengeId, run: entry.runId } }}
        asChild
      >
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('challenges:misc.updateLabel', { name: entry.name })}
          android_ripple={{ color: colors.line }}
          className="grow gap-5 p-5 ios:active:opacity-70"
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-label text-xs tracking-widest text-muted">
              {t('challenges:misc.updateApp')}
            </Text>
            <Icon name="arrow_forward" size={20} />
          </View>
          <Text className="font-sans text-3xl font-light leading-none tracking-tight text-chalk">
            {entry.name}
          </Text>
        </Pressable>
      </Link>
    </View>
  );
}
