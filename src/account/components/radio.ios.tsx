import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';

/** iOS has no radio button: a picked row wears the filled check circle, the others an empty circle. */
export function Radio({ selected }: { selected: boolean }) {
  const colors = useColors();
  return (
    <Icon
      name={selected ? 'radio_button_checked' : 'radio_button_unchecked'}
      size={22}
      color={selected ? colors.accent : colors.faint}
    />
  );
}
