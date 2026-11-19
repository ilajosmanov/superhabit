import { Alert } from 'react-native';

export const saveFailed = () =>
  Alert.alert("Couldn't save", 'The phone may be out of space. Free some up and try again.');
