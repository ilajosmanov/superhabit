import Constants from 'expo-constants';

export const SERVER_URL =
  process.env.EXPO_PUBLIC_SERVER_URL ??
  (Constants.expoConfig?.extra?.production === true
    ? 'https://reprepgo.app'
    : 'https://staging.reprepgo.app');

export const GOOGLE_WEB_CLIENT_ID =
  '408762936395-b66qcgf9a751gcv04p1jiorrier10amd.apps.googleusercontent.com';

export const GOOGLE_IOS_CLIENT_ID =
  '408762936395-7elgs938chpm5fiurtm07j87jdaq2r3c.apps.googleusercontent.com';

export class SessionGone extends Error {
  override name = 'SessionGone';
}
