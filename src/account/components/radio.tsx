import { Host, RadioButton } from '@expo/ui/jetpack-compose';
import { View } from 'react-native';

import { useColors } from '@/components/colors';

/**
 * Material's radio button, drawn only: the row around it takes the tap and tells TalkBack it is a radio,
 * so it has no click of its own.
 */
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
