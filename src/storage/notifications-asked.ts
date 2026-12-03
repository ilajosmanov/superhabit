import Storage from 'expo-sqlite/kv-store';

const KEY = 'notificationsAsked';

export const askedToNotify = () => Storage.getItemSync(KEY) !== null;

export const keepAskedToNotify = () => Storage.setItemSync(KEY, 'yes');
