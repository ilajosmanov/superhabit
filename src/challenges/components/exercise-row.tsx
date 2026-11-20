import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type PressableProps } from 'react-native';

import { ExerciseStack } from './exercise-stack';
import { Icon } from '@/components/icon';
import { useColors } from '@/components/colors';
import { PlainView } from '@/components/plain';

const row = StyleSheet.create({
  card: { overflow: 'hidden', borderRadius: 16 },
  body: { flex: 1, gap: 12 },
  title: { gap: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  amount: { alignItems: 'flex-end', gap: 4 },
});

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
    <PlainView style={[row.card, { backgroundColor: colors.surface }]}>
      <Pressable
        android_ripple={{ color: colors.line }}
        className="flex-row items-center gap-4 px-5 py-4 ios:active:opacity-70"
        {...pressable}
      >
        <PlainView style={row.body}>
          <PlainView style={row.title}>
            <Text className="font-sans text-lg tracking-tight text-chalk">{name}</Text>
            <PlainView style={row.line}>
              {icon && <Icon name={icon} size={14} color={colors.muted} />}
              <Text className="font-label text-xs tracking-wide text-muted">{line}</Text>
            </PlainView>
          </PlainView>
          <ExerciseStack exercises={exercises} />
          {children}
        </PlainView>
        <PlainView style={row.amount}>
          <Text className="font-sans text-5xl font-extralight leading-numeral tracking-tighter text-chalk">
            {amount}
          </Text>
          <Text className="font-label text-xs tracking-widest text-muted">{unit}</Text>
        </PlainView>
      </Pressable>
    </PlainView>
  );
}
