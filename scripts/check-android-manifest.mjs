import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(0, 'utf8'));
const manifest = config._internal.modResults.android.manifest.manifest;
const attributesOf = (tag, name) =>
  (manifest[tag] ?? []).map((entry) => entry.$).filter((attrs) => attrs['android:name'] === name);

assert.deepEqual(
  attributesOf('uses-feature', 'android.hardware.screen.portrait').map(
    (attrs) => attrs['android:required'],
  ),
  ['false'],
  'Keep portrait hardware optional. Enable ./plugins/optional-portrait.js in app.json and set android:required="false".',
);
assert.deepEqual(
  attributesOf('uses-permission', 'android.permission.ACCESS_WIFI_STATE').map(
    (attrs) => attrs['tools:node'],
  ),
  ['remove'],
  'Keep Wi-Fi hardware optional. Add android.permission.ACCESS_WIFI_STATE to android.blockedPermissions in app.json.',
);
