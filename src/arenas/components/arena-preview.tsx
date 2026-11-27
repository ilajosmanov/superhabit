import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import type { CallFailure } from '@/account/call';
import { people } from '@/arenas/arena-view';
import type { Invite, Refusal } from '@/arenas/contract';
import { inviteView } from '@/arenas/invite-view';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Screen } from '@/components/screen';

import { Rules } from './arena-row';
import { PeopleList } from './people';
import { failureText } from './unloaded';

const mono = 'font-label text-xs tracking-widest text-muted';

export function ArenaPreview({
  invite,
  live,
  joining,
  refused,
  failed,
  refresh,
  signIn,
  takeover,
  onJoin,
  onNickname,
  children,
}: {
  invite: Invite;
  live: boolean;
  joining: boolean;
  signIn: ReactNode;
  takeover: string | null;
  refused: Refusal | null;
  failed: CallFailure | null;
  refresh: { refreshing: boolean; onRefresh: () => void };
  onJoin: () => void;
  onNickname: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  const view = inviteView(invite, refused);
  return (
    <Screen
      refresh={refresh}
      footer={
        <View className="gap-3">
          {takeover && <Text className="font-sans text-sm text-soft">{takeover}</Text>}
          {view.note && (
            <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-soft">
              {view.note}
            </Text>
          )}
          {failed && <Text className="font-sans text-sm text-warn">{failureText(failed)}</Text>}
          {view.signIn ? (
            signIn
          ) : view.nickname ? (
            <PrimaryButton label="Pick a nickname" disabled={!live} onPress={onNickname} />
          ) : view.full ? (
            <PrimaryButton
              label="Check for a free seat"
              disabled={joining}
              onPress={refresh.onRefresh}
            />
          ) : (
            <PrimaryButton
              label={joining ? 'Joining…' : view.action}
              disabled={!view.open || !live}
              onPress={onJoin}
            />
          )}
        </View>
      }
    >
      <View className="gap-3">
        <View className="flex-row items-center gap-2">
          <Icon name={invite.public ? 'public' : 'link'} size={16} color={colors.muted} />
          <Text className={mono}>{view.kicker}</Text>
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
            <Text
              maxFontSizeMultiplier={1.1}
              className="font-sans text-[40px] font-extralight leading-none tracking-tighter text-chalk"
            >
              {fact.value}
            </Text>
            <Text className={mono}>{fact.unit}</Text>
          </View>
        ))}
      </View>

      {children}

      <Rules rules={view.rules} />

      <PeopleList
        title="WHO IS IN"
        right={invite.people.some((person) => person.alias) ? 'NAMES SHOW ONCE YOU SIGN IN' : ''}
        rows={people(invite)}
      />
    </Screen>
  );
}
