import { View } from 'react-native';
import { t } from 'i18next';

import { useColors } from '@/components/colors';
import { IconButton } from '@/components/icon-button';
import { PrimaryButton } from '@/components/primary-button';

export function PageFooter({
  remove,
  onDone,
}: {
  remove?: { label: string; onPress: () => void };
  onDone: () => void;
}) {
  const colors = useColors();
  return (
    <View className="flex-row gap-3">
      {remove && (
        <IconButton
          icon="delete"
          label={remove.label}
          color={colors.warn}
          fill={colors.line}
          diameter={60}
          onPress={remove.onPress}
        />
      )}
      <View className="flex-1">
        <PrimaryButton label={t('challenges:misc.done')} onPress={onDone} />
      </View>
    </View>
  );
}
