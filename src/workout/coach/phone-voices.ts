import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { installedVoices } from 'reprepgo-tts-voices';

export async function phoneVoices() {
  const [voices, installed] = await Promise.all([
    Speech.getAvailableVoicesAsync(),
    installedVoices(),
  ]);
  return installed ? voices.filter((voice) => installed.includes(voice.identifier)) : voices;
}

export const speechLanguage = (tag: string) =>
  Platform.OS === 'android' ? tag.split('-')[0] : tag;
