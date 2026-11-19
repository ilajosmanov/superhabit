import type { ComponentProps, ReactNode } from 'react';
import { Pressable, Text, View, type PressableProps } from 'react-native';

import { ExerciseStack } from './exercise-stack';
import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';

export function ExerciseRow({
  name,
  line,
  icon,
  exercises,
  amount,
  unit,
  children,
  ...pressable
}: {
  name: string;
  line: string;
  icon?: ComponentProps<typeof Icon>['name'];
  exercises: ComponentProps<typeof ExerciseStack>['exercises'];
  amount: string | number;
  unit: string;
  children?: ReactNode;
} & Omit<PressableProps, 'children'>) {
  const colors = useColors();
  return (
    <View className="overflow-hidden rounded-2xl bg-surface">
      <Pressable
        android_ripple={{ color: colors.line }}
        className="flex-row items-center gap-4 px-5 py-4 ios:active:opacity-70"
        {...pressable}
      >
        <View className="flex-1 gap-3">
          <View className="gap-1">
            <Text className="font-sans text-lg tracking-tight text-chalk">{name}</Text>
            <View className="flex-row items-center gap-1.5">
              {icon && <Icon name={icon} size={14} color={colors.muted} />}
              <Text className="font-label text-xs tracking-wide text-muted">{line}</Text>
            </View>
          </View>
          <ExerciseStack exercises={exercises} />
          {children}
        </View>
        <View className="items-end gap-1">
          <Text className="font-sans text-5xl font-extralight leading-numeral tracking-tighter text-chalk">
            {amount}
          </Text>
          <Text className="font-label text-xs tracking-widest text-muted">{unit}</Text>
        </View>
      </Pressable>
    </View>
  );
}
