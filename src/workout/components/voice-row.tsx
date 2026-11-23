import { useMachine } from '@xstate/react';
import { t } from 'i18next';
import { useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { haptic } from '@/components/haptics';
import { IconButton } from '@/components/icon-button';
import { Sheet } from '@/components/sheet';
import { TextButton } from '@/components/text-button';
import type { Language } from '@/i18n/resources';
import { coachVoiceChoice, keepCoachVoiceChoice } from '@/storage/coach-voice';
import { voicePicker } from '@/workout/coach/voice-picker';
import { keptVoice, type CoachVoice } from '@/workout/coach/voices';

import { Radio } from '@/components/radio';

const nameOf = (voice: CoachVoice | null) =>
  voice === null
    ? t('account:voice.phone')
    : (voice.name ?? t('account:voice.numbered', { number: voice.number }));

const noteOf = (voice: CoachVoice) => `${t(`account:voice.tiers.${voice.tier}`)} · ${voice.tag}`;

const openVoiceSettings = () =>
  void Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings());

export function VoiceRow({ language }: { language: Language }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState<string | null>(() => coachVoiceChoice(language));
  const [state, send] = useMachine(voicePicker, { input: language });
  const { voices, playing } = state.context;
  const chosen = voices === null ? null : keptVoice(voices, kept);
  const choose = (voice: CoachVoice | null) => {
    if (voice?.id !== chosen?.id) haptic('select');
    keepCoachVoiceChoice(language, voice?.id ?? null);
    setKept(voice?.id ?? null);
    if (voice) send({ type: 'play', voice });
    else send({ type: 'stop' });
  };
  const shown = voices?.length === 0 ? t('account:voice.none') : nameOf(chosen);
  return (
    <View className="border-t border-line pt-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('account:voice.label', { voice: shown })}
        android_ripple={{ color: colors.line }}
        onPress={() => setOpen(true)}
        className="gap-1 ios:active:opacity-70"
      >
        <Text className="font-sans text-base text-chalk">{t('account:voice.title')}</Text>
        <Text className="font-sans text-sm text-muted">{voices === null ? ' ' : shown}</Text>
      </Pressable>
      <Sheet
        open={open}
        onDismiss={() => {
          send({ type: 'stop' });
          setOpen(false);
        }}
      >
        <View className="gap-2">
          <Text
            accessibilityRole="header"
            className="font-sans text-3xl font-light leading-tight tracking-tight text-chalk"
          >
            {t('account:voice.title')}
          </Text>
          {voices !== null && voices.length > 0 && (
            <View accessibilityRole="radiogroup">
              {[null, ...voices].map((voice) => (
                <View key={voice?.id ?? 'phone'} className="min-h-14 flex-row items-center gap-3.5">
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityLabel={nameOf(voice)}
                    accessibilityState={{ checked: voice?.id === chosen?.id }}
                    android_ripple={{ color: colors.line }}
                    onPress={() => choose(voice)}
                    className="flex-1 flex-row items-center gap-3.5 py-2 ios:active:opacity-70"
                  >
                    <Radio selected={voice?.id === chosen?.id} />
                    <View className="flex-1">
                      <Text className="font-sans text-lg tracking-tight text-chalk">
                        {nameOf(voice)}
                      </Text>
                      {voice && (
                        <Text className="font-sans text-sm text-muted">{noteOf(voice)}</Text>
                      )}
                    </View>
                  </Pressable>
                  {voice && (
                    <IconButton
                      icon={playing?.id === voice.id ? 'stop' : 'play_arrow'}
                      label={
                        playing?.id === voice.id
                          ? t('account:voice.stop')
                          : t('account:voice.play', { voice: nameOf(voice) })
                      }
                      onPress={() =>
                        send(playing?.id === voice.id ? { type: 'stop' } : { type: 'play', voice })
                      }
                      edge
                    />
                  )}
                </View>
              ))}
            </View>
          )}
          {voices?.length === 0 && (
            <Text className="font-sans text-base text-chalk">{t('account:voice.none')}</Text>
          )}
          {Platform.OS === 'android' ? (
            <TextButton
              label={t('account:voice.moreAndroid')}
              icon="open_in_new"
              onPress={openVoiceSettings}
              start
            />
          ) : (
            <Text className="font-sans text-sm text-muted">{t('account:voice.moreIos')}</Text>
          )}
        </View>
      </Sheet>
    </View>
  );
}
