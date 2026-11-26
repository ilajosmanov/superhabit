import { Host, Picker, Text } from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';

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
  const selected = choices.find((choice) => choice === value) ?? null;
  return (
    <Host ignoreSafeArea="all" matchContents={{ vertical: true }}>
      <Picker<T | null>
        selection={selected}
        onSelectionChange={(choice) => {
          if (choice === null || choice === value || disabled.includes(choice)) return;
          onChange(choice);
        }}
        modifiers={[pickerStyle('segmented')]}
      >
        {choices.map((choice) => (
          <Text key={choice} modifiers={[tag(choice)]}>
            {label(choice)}
          </Text>
        ))}
      </Picker>
    </Host>
  );
}
