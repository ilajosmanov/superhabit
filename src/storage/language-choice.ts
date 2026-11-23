import Storage from 'expo-sqlite/kv-store';

const KEY = 'language';

export const languageChoice = () => Storage.getItemSync(KEY);

export function keepLanguageChoice(choice: string | null) {
  if (choice === null) Storage.removeItemSync(KEY);
  else Storage.setItemSync(KEY, choice);
}
