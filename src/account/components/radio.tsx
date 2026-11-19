import { Host, RadioButton } from '@expo/ui/jetpack-compose';
import { View } from 'react-native';

import { useColors } from '@/components/colors';

export function Radio({ selected }: { selected: boolean }) {
  const colors = useColors();
  return (
    <View importantForAccessibility="no-hide-descendants">
      <Host matchContents>
        <RadioButton
          selected={selected}
          colors={{ selectedColor: colors.accent, unselectedColor: colors.faint }}
        />
      </Host>
    </View>
  );
}
