import { Column, Host, RadioButton, Row, Text } from '@expo/ui/jetpack-compose';
import {
  fillMaxWidth,
  padding,
  selectable,
  defaultMinSize,
  selectableGroup,
  weight,
} from '@expo/ui/jetpack-compose/modifiers';

import { useColors } from '@/components/colors';

type VoiceLine = {
  key: string;
  name: string;
  note: string | null;
  selected: boolean;
  onPress: () => void;
};

export function VoiceList({ lines }: { lines: readonly VoiceLine[] }) {
  const colors = useColors();
  return (
    <Host matchContents={{ vertical: true }}>
      <Column modifiers={[fillMaxWidth(), selectableGroup()]}>
        {lines.map((line) => (
          <Row
            key={line.key}
            verticalAlignment="center"
            horizontalArrangement={{ spacedBy: 14 }}
            modifiers={[
              fillMaxWidth(),
              defaultMinSize({ minHeight: 56 }),
              selectable(line.selected, line.onPress, 'radioButton'),
              padding(0, 8, 0, 8),
            ]}
          >
            <RadioButton
              selected={line.selected}
              colors={{ selectedColor: colors.accent, unselectedColor: colors.faint }}
            />
            <Column modifiers={[weight(1)]}>
              <Text color={colors.chalk} style={{ fontFamily: 'Geist', fontSize: 18 }}>
                {line.name}
              </Text>
              {line.note !== null && (
                <Text color={colors.muted} style={{ fontFamily: 'Geist', fontSize: 14 }}>
                  {line.note}
                </Text>
              )}
            </Column>
          </Row>
        ))}
      </Column>
    </Host>
  );
}
