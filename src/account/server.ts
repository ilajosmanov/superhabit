import Constants from 'expo-constants';

/**
 * The Worker the app talks to (server/ in this repo): production for the store app, staging for the dev app,
 * unless `EXPO_PUBLIC_SERVER_URL` was set when Metro started or the release was built (Expo inlines it then;
 * unset, it inlines `undefined`).
 */
export const SERVER_URL =
  process.env.EXPO_PUBLIC_SERVER_URL ??
  (Constants.expoConfig?.extra?.production === true
    ? 'https://reprepgo.app'
    : 'https://staging.reprepgo.app');

/** Our Web client in Google Cloud: Google's sign-in gives the phone an ID token for it, and the server checks that. */
export const GOOGLE_WEB_CLIENT_ID =
  '408762936395-b66qcgf9a751gcv04p1jiorrier10amd.apps.googleusercontent.com';

/** Our iOS client in Google Cloud: Google's sign-in SDK on iPhone needs it to start (Android doesn't use it). */
export const GOOGLE_IOS_CLIENT_ID =
  '408762936395-7elgs938chpm5fiurtm07j87jdaq2r3c.apps.googleusercontent.com';

/**
 * The server answered that the session is gone: a Google account sends nothing until you sign in again;
 * an anonymous one goes back to `local`.
 */
export class SessionGone extends Error {}
