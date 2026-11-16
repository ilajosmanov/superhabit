import {
  Host,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
  Text,
} from '@expo/ui/jetpack-compose';
import { fillMaxWidth } from '@expo/ui/jetpack-compose/modifiers';

import { COMPOSE_LABEL } from '@/theme';

import { useColors } from './colors';
import { haptic } from './haptics';

/**
 * Material's segmented row, one choice of a few, as wide as its parent: the inactive fill sits just off
 * the ground. `value` may be none of them (a number typed by hand). A tick on each change: Material's
 * control plays none. `disabled` choices show but can't be picked.
 */
export function Segments<T extends string | number>({
  choices,
  value,
  onChange,
  label = String,
  disabled = [],
}: {
  choices: readonly T[];
  value: unknown;
  onChange: (choice: T) => void;
  label?: (choice: T) => string;
  disabled?: readonly T[];
}) {
  const colors = useColors();
  return (
    <Host matchContents={{ vertical: true }}>
      <SingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
        {choices.map((choice) => (
          <SegmentedButton
            key={choice}
            selected={choice === value}
            enabled={!disabled.includes(choice)}
            onClick={() => {
              if (choice === value) return;
              haptic('select');
              onChange(choice);
            }}
            colors={{
              activeContainerColor: colors.line,
              inactiveContainerColor: colors.ground,
              activeBorderColor: colors.edge,
              inactiveBorderColor: colors.edge,
              activeContentColor: colors.chalk,
              inactiveContentColor: colors.muted,
              disabledInactiveContainerColor: colors.ground,
              disabledInactiveBorderColor: colors.edge,
              disabledInactiveContentColor: colors.edge,
            }}
          >
            <SegmentedButton.Label>
              <Text style={COMPOSE_LABEL}>{label(choice)}</Text>
            </SegmentedButton.Label>
          </SegmentedButton>
        ))}
      </SingleChoiceSegmentedButtonRow>
    </Host>
  );
}
