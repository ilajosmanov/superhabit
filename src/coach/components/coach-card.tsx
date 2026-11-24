import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Entry } from '@/coach/entry';
import { MIN_TRAINED_DAYS } from '@/coach/month';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { Tag } from '@/components/tag';
import { lit } from '@/theme';

function Card({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress?: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <View className="overflow-hidden rounded-3xl border border-line">
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          android_ripple={{ color: colors.line }}
          onPress={onPress}
          className="gap-3 p-5 ios:active:opacity-70"
        >
          {children}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={label} className="gap-3 p-5">
          {children}
        </View>
      )}
    </View>
  );
}

export function CoachCard({ entry }: { entry: Entry }) {
  const colors = useColors();
  const router = useRouter();
  const open = () => router.push('/coach');

  if (entry.kind === 'locked')
    return (
      <Card
        label="Coach, part of Pro: a look back at your month, and challenges for the next one"
        onPress={() => router.push({ pathname: '/pro', params: { from: 'coach' } })}
      >
        <View className="flex-row items-center justify-between">
          <Text className="font-label text-xs tracking-widest text-muted">COACH</Text>
          <Tag label="PRO" />
        </View>
        <Text className="font-sans text-xl tracking-tight text-chalk">
          A look back at your month
        </Text>
        <Text className="font-sans text-sm leading-normal text-muted">
          What got stronger, what slipped, and challenges for the next month.
        </Text>
      </Card>
    );

  if (entry.kind === 'early')
    return (
      <Card
        label={`Coach: train ${entry.left} more ${entry.left === 1 ? 'day' : 'days'} for your first review`}
      >
        <View className="flex-row items-center justify-between">
          <Text className="font-label text-xs tracking-widest text-muted">COACH</Text>
          <Text className="font-label text-xs tracking-widest text-muted">
            {entry.trained} OF {MIN_TRAINED_DAYS} DAYS
          </Text>
        </View>
        <Text className="font-sans text-base leading-normal text-soft">
          Train {entry.left} more {entry.left === 1 ? 'day' : 'days'}, and the coach can look back
          at your month.
        </Text>
      </Card>
    );

  if (entry.kind === 'ready')
    return (
      <Card
        label="Your month is ready. See how it went and get next month's challenges"
        onPress={() => router.push({ pathname: '/coach', params: { write: 'yes' } })}
      >
        <Text className="font-label text-xs tracking-widest text-muted">COACH</Text>
        <Text className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk">
          Your month is ready
        </Text>
        <View className="flex-row items-end justify-between gap-4">
          <Text className="shrink font-sans text-base leading-normal text-soft">
            See how it went and get next month's challenges.
          </Text>
          <View className="h-11 justify-center rounded-full bg-accent px-6" style={lit}>
            <Text className="font-sans text-base font-semibold tracking-tight text-ink">
              See it
            </Text>
          </View>
        </View>
      </Card>
    );

  return (
    <Card label={`Your coach review. Next: ${entry.focus}`} onPress={open}>
      <View className="flex-row items-center gap-4">
        <View className="flex-1 gap-1">
          <Text className="font-label text-xs tracking-widest text-muted">COACH · NEXT</Text>
          <Text numberOfLines={1} className="font-sans text-lg tracking-tight text-chalk">
            {entry.focus}
          </Text>
        </View>
        <Icon name="chevron_right" size={20} color={colors.muted} />
      </View>
    </Card>
  );
}
