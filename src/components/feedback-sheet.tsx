import { useState, type ReactNode } from 'react';
import { AccessibilityInfo, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useColors } from './colors';
import { sendFeedback, type Feedback } from './feedback';
import { Icon } from './icon';
import { PrimaryButton } from './primary-button';
import { useSnackbar } from './snackbar';
import { Sheet } from './sheet';
import { TextButton } from './text-button';

export function FeedbackSheet({
  open,
  onClose,
  words,
  optional = false,
  note,
  draft,
  onSent,
  children,
}: {
  open: boolean;
  onClose: () => void;
  words: { kicker: string; title: string; lede?: string; placeholder: string };
  optional?: boolean;
  note?: string;
  draft: (message: string) => Feedback | null;
  onSent?: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  const { t } = useTranslation();
  const notify = useSnackbar();
  const [message, setMessage] = useState('');
  const [focused, setFocused] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = draft(message.trim());
  const couldNotSend = optional
    ? t('feedback.couldNotSendAnswers')
    : t('feedback.couldNotSendMessage');
  const close = () => {
    setFocused(false);
    onClose();
  };
  const send = () => {
    if (!current || !sendFeedback(current)) {
      AccessibilityInfo.announceForAccessibilityWithOptions(couldNotSend, { queue: true });
      setFailed(true);
      return;
    }
    setFailed(false);
    setMessage('');
    close();
    onSent?.();
    notify?.(t('feedback.sent'));
  };
  return (
    <Sheet
      open={open}
      onDismiss={close}
      pinFooter={focused}
      footer={
        <View className="flex-row items-center gap-3">
          <TextButton label={t('actions.notNow')} onPress={close} color={colors.muted} />
          <View className="flex-1">
            <PrimaryButton
              label={failed ? t('actions.tryAgain') : t('actions.send')}
              accessibilityLabel={failed ? t('feedback.sendAgain') : t('feedback.send')}
              disabled={!current?.message}
              onPress={send}
            />
          </View>
        </View>
      }
    >
      <View className="gap-2.5">
        <Text className="font-label text-xs tracking-widest text-muted">{words.kicker}</Text>
        <Text
          accessibilityRole="header"
          className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
        >
          {words.title}
        </Text>
        {words.lede && (
          <Text className="font-sans text-base leading-normal text-soft">{words.lede}</Text>
        )}
      </View>

      {children}

      <View className={optional ? 'gap-3' : 'gap-2.5'}>
        {optional && (
          <View className="flex-row justify-between">
            <Text className="font-label text-xs tracking-widest text-muted">
              {t('feedback.anythingElse')}
            </Text>
            <Text className="font-label text-xs tracking-widest text-subtle">
              {t('feedback.optional')}
            </Text>
          </View>
        )}
        <TextInput
          accessibilityLabel={optional ? t('feedback.anythingElseLabel') : t('feedback.yours')}
          value={message}
          onChangeText={setMessage}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          multiline
          maxLength={1000}
          cursorColor={colors.mark}
          selectionColor={colors.line}
          selectionHandleColor={colors.mark}
          placeholder={words.placeholder}
          placeholderTextColor={colors.faint}
          textAlignVertical="top"
          className={`${optional ? 'h-22' : 'h-28'} rounded-2xl bg-ground font-sans text-base text-chalk`}
          style={{
            borderWidth: 1.5,
            borderColor: focused ? colors.mark : 'transparent',
            paddingHorizontal: 16,
            paddingVertical: 14,
          }}
        />
        {note && (
          <View className="flex-row items-center gap-2">
            <Icon name="smartphone" size={16} color={colors.muted} />
            <Text className="flex-1 font-sans text-sm text-muted">{note}</Text>
          </View>
        )}
      </View>

      {failed && (
        <View className="flex-row items-center gap-2.5">
          <Icon name="error" size={20} color={colors.warn} />
          <Text className="flex-1 font-sans text-sm text-chalk">{couldNotSend}</Text>
        </View>
      )}
    </Sheet>
  );
}
