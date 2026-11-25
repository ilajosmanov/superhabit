import { useRouter } from 'expo-router';

import { LanguageScreen } from '@/account/components/language-row';
import { chooseLanguage, chosenLanguage, phoneLanguage } from '@/i18n/i18n';

export default function LanguageRoute() {
  const router = useRouter();
  return (
    <LanguageScreen
      chosen={chosenLanguage()}
      phone={phoneLanguage()}
      onChoose={(choice) => void chooseLanguage(choice).then(() => router.navigate('/me'))}
    />
  );
}
