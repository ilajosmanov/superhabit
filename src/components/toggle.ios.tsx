import { Host, Toggle as SwiftToggle } from '@expo/ui/swift-ui';
import { disabled as off, labelsHidden, tint } from '@expo/ui/swift-ui/modifiers';

import { useColors } from './colors';

export function Toggle({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <Host ignoreSafeArea="all" matchContents>
      <SwiftToggle
        label={label}
        isOn={value}
        onIsOnChange={onChange}
        modifiers={[labelsHidden(), tint(colors.accent), off(disabled)]}
      />
    </Host>
  );
}
