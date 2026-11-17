import {
  DropdownMenu,
  DropdownMenuItem,
  FilledIconButton,
  Host,
  RNHostView,
  Text,
} from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';

import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import type { ShareRow, ShareTarget } from '@/challenges/share-targets';
import { dark as colors } from '@/theme';

/**
 * The replay's share button: Material's menu of where the take goes. With one row (no Instagram on the
 * phone) the button sends there at once, as a menu of one would only add a tap. Always dark, over video.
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
  const [open, setOpen] = useState(false);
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
    <Host matchContents>
      <DropdownMenu expanded={open} onDismissRequest={() => setOpen(false)} color={colors.surface}>
        <DropdownMenu.Trigger>
          <FilledIconButton
            enabled={!disabled}
            onClick={() => setOpen(true)}
            colors={{ containerColor: fill, contentColor: colors.chalk }}
            modifiers={[semantics({ contentDescription: label })]}
          >
            <RNHostView matchContents>
              <Icon name="share" size={24} color={colors.chalk} />
            </RNHostView>
          </FilledIconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {rows.map(({ target, title, note, enabled }) => (
            <DropdownMenuItem
              key={target}
              enabled={enabled}
              onClick={() => {
                setOpen(false);
                onPick(target);
              }}
              elementColors={{ textColor: colors.chalk, disabledTextColor: colors.faint }}
            >
              <DropdownMenuItem.Text>
                <Text style={{ fontFamily: 'Geist', fontSize: 16 }}>{title}</Text>
              </DropdownMenuItem.Text>
              {note && (
                <DropdownMenuItem.TrailingIcon>
                  <Text color={colors.muted} style={{ fontFamily: 'Geist Mono', fontSize: 12 }}>
                    {note}
                  </Text>
                </DropdownMenuItem.TrailingIcon>
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenu.Items>
      </DropdownMenu>
    </Host>
  );
}
