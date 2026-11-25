import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { ArmFigure } from '@/components/illustrations';
import { PrimaryButton } from '@/components/primary-button';
import { Tag } from '@/components/tag';

export function ProTeaser({
  title,
  sentence,
  onPro,
  children,
}: {
  title: string;
  sentence: string;
  onPro: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <View
      className="gap-6 rounded-3xl border border-edge px-6 pb-6 pt-7"
      style={{
        backgroundImage: `radial-gradient(ellipse at 85% 0%, ${colors.surface} 0%, ${colors.ground} 75%)`,
      }}
    >
      <View className="flex-row items-center justify-between">
        <ArmFigure size={44} color={colors.mark} />
        <Tag label="PRO" />
      </View>
      <View className="gap-3">
        <Text
          accessibilityRole="header"
          className="font-sans text-[34px] font-extralight leading-tight tracking-tighter text-chalk"
        >
          {title}
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">{sentence}</Text>
      </View>
      <View importantForAccessibility="no-hide-descendants">{children}</View>
      <PrimaryButton label="See Pro" onPress={onPro} />
    </View>
  );
}
