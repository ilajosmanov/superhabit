import { useMachine } from '@xstate/react';
import { Text, View } from 'react-native';

import { refusalText } from '@/arenas/arena-view';
import { nicknameShape } from '@/arenas/contract';
import { nickname } from '@/arenas/nickname';
import { Chip, ChipRow } from '@/components/chip';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Sheet } from '@/components/sheet';
import { TonalButton } from '@/components/tonal-button';

import { NicknameInput, SHAPE } from './nickname-input';
import { failureText } from './unloaded';

function NicknameFlow({ onDone }: { onDone: (name: string) => void }) {
  const colors = useColors();
  const [state, send] = useMachine(nickname, { input: { onDone } });
  const { name, check, failed, refused } = state.context;
  const shape = name === '' ? null : nicknameShape(name);
  const free = check?.free === true;
  const taken = check !== null && !free;
  const bad = shape !== null || taken;

  if (state.matches('confirming') || state.matches('saving') || state.matches('done')) {
    return (
      <>
        <View className="gap-3">
          <Text className="font-label text-xs tracking-widest text-muted">EVERYONE WILL SEE</Text>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.2}
            className="font-sans text-6xl font-extralight tracking-tighter text-chalk"
          >
            {name}
          </Text>
          <Text className="font-sans text-base leading-normal text-soft">
            You can&apos;t change it later. Your real name stays private.
          </Text>
        </View>
        <View className="flex-row items-center gap-3">
          <TonalButton label="Change" onPress={() => send({ type: 'change' })} />
          <View className="flex-1">
            <PrimaryButton
              label="Yes, that's me"
              disabled={!state.matches('confirming')}
              onPress={() => send({ type: 'save' })}
            />
          </View>
        </View>
      </>
    );
  }

  const hint = refused
    ? refusalText(refused)
    : failed
      ? failureText(failed)
      : shape
        ? SHAPE[shape]
        : check === null
          ? name === ''
            ? null
            : 'Checking…'
          : free
            ? 'Free'
            : 'Someone has that one. Try:';
  const tint = bad || failed || refused ? colors.warn : free ? colors.mark : colors.muted;
  return (
    <>
      <View className="gap-3">
        <Text accessibilityRole="header" className="font-sans text-4xl font-light text-chalk">
          Pick a nickname
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          People in your arenas see it. It stays yours for good: nobody else can take it, and it
          can&apos;t be changed.
        </Text>
      </View>
      <View className="gap-2">
        <NicknameInput
          label="Nickname"
          value={name}
          tint={tint}
          autoFocus
          returnKeyType="next"
          onChange={(typed) => send({ type: 'type', name: typed })}
          onSubmit={() => send({ type: 'next' })}
        />
        {hint && (
          <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
            {(free || bad || refused) && (
              <Icon name={free ? 'check_circle' : 'error'} size={18} color={tint} filled={free} />
            )}
            <Text className="font-sans text-base" style={{ color: tint }}>
              {hint}
            </Text>
          </View>
        )}
        {taken && check.ideas.length > 0 && (
          <ChipRow>
            {check.ideas.map((idea) => (
              <Chip
                key={idea}
                label={idea}
                selected={false}
                onPress={() => send({ type: 'type', name: idea })}
              />
            ))}
          </ChipRow>
        )}
      </View>
      <PrimaryButton label="Next" disabled={!free} onPress={() => send({ type: 'next' })} />
    </>
  );
}

export function NicknameSheet({
  open,
  onDismiss,
  onDone,
}: {
  open: boolean;
  onDismiss: () => void;
  onDone: (name: string) => void;
}) {
  return (
    <Sheet open={open} onDismiss={onDismiss} pinFooter={false}>
      <NicknameFlow onDone={onDone} />
    </Sheet>
  );
}
