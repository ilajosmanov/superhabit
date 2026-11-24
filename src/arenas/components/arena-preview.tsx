import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { FAILURE_TEXT, type CallFailure } from '@/account/call';
import { inviteView } from '@/arenas/arena-view';
import type { Invite, Refusal } from '@/arenas/contract';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';

import { Rules } from './arena-row';
import { NicknameSheet } from './nickname-sheet';
import { AnonymousList } from './people';

const mono = 'font-label text-xs tracking-widest text-muted';

export function ArenaPreview({
  invite,
  busy,
  refused,
  failed,
  onJoin,
  onClear,
  children,
}: {
  invite: Invite;
  busy: boolean;
  refused: Refusal | null;
  failed: CallFailure | null;
  onJoin: () => void;
  onClear: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  const view = inviteView(invite, refused);
  return (
    <Screen
      footer={
        <View className="gap-3">
          {view.note && (
            <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-soft">
              {view.note}
            </Text>
          )}
          {failed && <Text className="font-sans text-sm text-warn">{FAILURE_TEXT[failed]}</Text>}
          <PrimaryButton
            label={busy ? 'Joining…' : view.action}
            disabled={!view.open || busy}
            onPress={onJoin}
          />
        </View>
      }
    >
      <View className="gap-3">
        <View className="flex-row items-center gap-2">
          <Icon name="link" size={16} color={colors.muted} />
          <Text className={mono}>PRIVATE · FROM AN INVITE LINK</Text>
        </View>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
          className="font-sans text-5xl font-extralight leading-tight tracking-tighter text-chalk"
        >
          {invite.name}
        </Text>
      </View>

      <View className="-mx-2 flex-row flex-wrap gap-y-6">
        {view.facts.map((fact) => (
          <View
            key={fact.label}
            accessible
            accessibilityLabel={`${fact.label} ${fact.value} ${fact.unit}`.toLowerCase()}
            className="w-1/2 gap-2 px-2"
          >
            <Text className={mono}>{fact.label}</Text>
            <View className="flex-row items-baseline gap-1.5">
              <Text
                maxFontSizeMultiplier={1.1}
                className="font-sans text-[40px] font-extralight leading-none tracking-tighter text-chalk"
              >
                {fact.value}
              </Text>
              <Text className={`shrink ${mono}`}>{fact.unit}</Text>
            </View>
          </View>
        ))}
      </View>

      {children}

      <Rules rules={view.rules} />

      <AnonymousList people={view.people} />

      <NicknameSheet open={refused === 'nickname'} onDismiss={onClear} onDone={onJoin} />
    </Screen>
  );
}
