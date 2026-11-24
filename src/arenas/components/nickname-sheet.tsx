import { useMachine } from '@xstate/react';
import { Text, TextInput, View } from 'react-native';

import { FAILURE_TEXT } from '@/account/call';
import { nickname } from '@/arenas/nickname';
import { nicknameShape } from '@/arenas/nickname-shape';
import { Chip, ChipRow } from '@/components/chip';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { Sheet } from '@/components/sheet';
import { TonalButton } from '@/components/tonal-button';

const SHAPE = {
  short: 'At least 3 characters.',
  long: '20 characters at most.',
  start: 'Start with a letter.',
  characters: 'Letters, digits, dots and underscores only.',
} as const;

function NicknameFlow({
  logic,
  onDone,
}: {
  logic: typeof nickname;
  onDone: (name: string) => void;
}) {
  const colors = useColors();
  const [state, send] = useMachine(logic, { input: { onDone } });
  const { name, check, failed } = state.context;
  const shape = name === '' ? null : nicknameShape(name);
  const free = check?.free === true && check.valid;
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

  const hint = failed
    ? FAILURE_TEXT[failed]
    : shape
      ? SHAPE[shape]
      : check === null
        ? name === ''
          ? null
          : 'Checking…'
        : free
          ? 'Free'
          : check.valid
            ? 'Someone has that one. Try:'
            : "That one can't be used. Try another.";
  const tint = bad || failed ? colors.warn : free ? colors.mark : colors.muted;
  return (
    <>
      <View className="gap-3">
        <Text accessibilityRole="header" className="font-sans text-4xl font-light text-chalk">
          Pick a nickname
        </Text>
        <Text className="font-sans text-base leading-normal text-soft">
          People in your arenas know you by it. It stays yours for good: nobody else can take it,
          and it can&apos;t be changed.
        </Text>
      </View>
      <View className="gap-2">
        <Text className="font-label text-xs tracking-widest" style={{ color: tint }}>
          NICKNAME
        </Text>
        <View
          className="h-14 justify-center rounded-2xl border-2 px-4"
          style={{ borderColor: tint }}
        >
          <TextInput
            accessibilityLabel="Nickname"
            value={name}
            onChangeText={(typed) => send({ type: 'type', name: typed.trim() })}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={24}
            returnKeyType="next"
            onSubmitEditing={() => send({ type: 'next' })}
            cursorColor={colors.mark}
            selectionColor={colors.line}
            maxFontSizeMultiplier={1.2}
            className="h-8 p-0 font-sans text-xl text-chalk"
          />
        </View>
        {hint && (
          <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
            {(free || bad) && (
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
  logic = nickname,
}: {
  open: boolean;
  onDismiss: () => void;
  onDone: (name: string) => void;
  logic?: typeof nickname;
}) {
  return (
    <Sheet open={open} onDismiss={onDismiss} pinFooter={false}>
      <NicknameFlow logic={logic} onDone={onDone} />
    </Sheet>
  );
}
