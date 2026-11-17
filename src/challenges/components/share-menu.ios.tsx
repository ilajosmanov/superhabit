import { Button, Host, Menu, RNHostView, Text } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  disabled as off,
  frame,
  menuIndicator,
  menuOrder,
} from '@expo/ui/swift-ui/modifiers';
import { View } from 'react-native';

import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import type { ShareRow, ShareTarget } from '@/challenges/share-targets';
import { dark as colors } from '@/theme';

const SIDE = 44;

/**
 * The replay's share button: iOS's menu of where the take goes, a row's note as its subtitle. With one
 * row (no Instagram on the phone) the button sends there at once; the Android file holds Material's.
 */
export function ShareMenu({
  label,
  rows,
  fill,
  disabled,
  onPick,
}: {
  label: string;
  rows: readonly ShareRow[];
  fill: string;
  disabled: boolean;
  onPick: (target: ShareTarget) => void;
}) {
  if (rows.length === 1)
    return (
      <IconButton
        icon="share"
        label={label}
        fill={fill}
        disabled={disabled}
        onPress={() => onPick(rows[0].target)}
      />
    );
  return (
    <Host matchContents style={{ minWidth: SIDE, minHeight: SIDE }}>
      <Menu
        label={
          <RNHostView matchContents>
            <View
              style={{
                width: SIDE,
                height: SIDE,
                borderRadius: SIDE / 2,
                backgroundColor: fill,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="share" size={24} color={colors.chalk} />
            </View>
          </RNHostView>
        }
        modifiers={[
          menuIndicator('hidden'),
          // Opened from the top of the screen it drops down; keep the order either way.
          menuOrder('fixed'),
          frame({ minWidth: SIDE, minHeight: SIDE }),
          accessibilityLabel(label),
          off(disabled),
        ]}
      >
        {rows.map(({ target, title, note, enabled }) => (
          <Button key={target} onPress={() => onPick(target)} modifiers={[off(!enabled)]}>
            {/* A menu row's second text is its subtitle. */}
            {note ? (
              [<Text key="title">{title}</Text>, <Text key="note">{note}</Text>]
            ) : (
              <Text>{title}</Text>
            )}
          </Button>
        ))}
      </Menu>
    </Host>
  );
}
