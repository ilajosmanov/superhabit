import { View } from 'react-native';

import { useColors } from '@/components/colors';
import { IconButton } from '@/components/icon-button';
import { PrimaryButton } from '@/components/primary-button';

/** A builder page's foot, pinned under the sheet's scroll: Done, after a remove when there's one. */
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
        <PrimaryButton label="Done" onPress={onDone} />
      </View>
    </View>
  );
}
