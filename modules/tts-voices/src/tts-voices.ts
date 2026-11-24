import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{ installed(): Promise<string[] | null> }>('TtsVoices');

export const installedVoices = async () => (native ? native.installed() : null);
