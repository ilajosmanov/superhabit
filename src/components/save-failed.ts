import { Alert } from 'react-native';
import { t } from 'i18next';

export const saveFailed = () => Alert.alert(t('saveFailed.title'), t('saveFailed.text'));
