import { coachLanguage } from '@/workout/coach/speech';
import { VoiceScreen } from '@/workout/components/voice-row';

export default function VoiceRoute() {
  return <VoiceScreen language={coachLanguage()} />;
}
