import { useMachine } from '@xstate/react';
import { useIsFocused, useRouter } from 'expo-router';
import { t } from 'i18next';
import { useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { SettingsGroup, SettingsRow } from '@/components/settings';
import { haptic } from '@/components/haptics';
import type { Language } from '@/i18n/resources';
import { LANGUAGE_NAMES } from '@/i18n/names';
import { coachVoiceChoice, keepCoachVoiceChoice } from '@/storage/coach-voice';
import { voicePicker } from '@/workout/coach/voice-picker';
import { keptVoice, type CoachVoice } from '@/workout/coach/voices';

import { ChoiceList } from '@/components/choice-list';

const nameOf = (voice: CoachVoice | null) =>
  voice === null
    ? t('account:voice.phone')
    : (voice.name ?? t('account:voice.numbered', { number: voice.number }));

const noteOf = (voice: CoachVoice) => `${t(`account:voice.tiers.${voice.tier}`)} · ${voice.tag}`;

const openVoiceSettings = () =>
  void Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings());

export function VoiceRow({ language }: { language: Language }) {
  const router = useRouter();
  const focused = useIsFocused();
  const [state] = useMachine(voicePicker, { input: language });
  const { voices } = state.context;
  const kept = focused ? coachVoiceChoice(language) : null;
  const shown =
    voices === null
      ? ' '
      : voices.length === 0
        ? t('account:voice.none')
        : nameOf(keptVoice(voices, kept));
  return (
    <SettingsRow
      icon="record_voice_over"
      label={t('account:voice.title')}
      value={shown}
      trail="open"
      onPress={() => router.push('/profile/voice')}
    />
  );
}

export function VoiceScreen({ language }: { language: Language }) {
  const [state, send] = useMachine(voicePicker, { input: language });
  const { voices, playing } = state.context;
  const [kept, setKept] = useState<string | null>(() => coachVoiceChoice(language));
  const chosen = voices === null ? null : keptVoice(voices, kept);
  const choose = (voice: CoachVoice | null) => {
    if (voice !== null && voice.id === playing?.id) return send({ type: 'stop' });
    if (voice?.id !== chosen?.id) haptic('select');
    keepCoachVoiceChoice(language, voice?.id ?? null);
    setKept(voice?.id ?? null);
    if (voice) send({ type: 'play', voice });
    else send({ type: 'stop' });
  };
  const android = Platform.OS === 'android';
  return (
    <Screen title={t('account:voice.title')} intro={t('account:voice.intro')}>
      <View className="gap-2">
        <Text
          accessibilityRole="header"
          className="pl-4 font-label text-xs tracking-widest text-muted"
        >
          {LANGUAGE_NAMES[language].toLocaleUpperCase()}
        </Text>
        <View className="overflow-hidden rounded-[20px] bg-surface px-2 py-1">
          {voices !== null && voices.length > 0 && (
            <ChoiceList
              lines={[null, ...voices].map((voice) => ({
                key: voice?.id ?? 'phone',
                name: nameOf(voice),
                note:
                  voice === null
                    ? null
                    : playing?.id === voice.id
                      ? t('account:voice.playing')
                      : noteOf(voice),
                selected: voice?.id === chosen?.id,
                onPress: () => choose(voice),
              }))}
            />
          )}
          {voices?.length === 0 && (
            <Text className="px-2 py-4 font-sans text-base text-chalk">
              {t('account:voice.none')}
            </Text>
          )}
        </View>
      </View>
      {android ? (
        <SettingsGroup footer={t('account:voice.moreAndroidNote')}>
          <SettingsRow
            icon="download"
            label={t('account:voice.moreAndroid')}
            trail="away"
            onPress={openVoiceSettings}
          />
        </SettingsGroup>
      ) : (
        <Text className="px-4 font-sans text-[13px] leading-snug text-muted">
          {t('account:voice.moreIos')}
        </Text>
      )}
    </Screen>
  );
}
