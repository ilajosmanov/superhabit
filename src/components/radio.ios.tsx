import { useColors } from './colors';
import { Icon } from './icon';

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
