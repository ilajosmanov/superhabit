const { withAndroidManifest } = require('expo/config-plugins');

const PORTRAIT = 'android.hardware.screen.portrait';

module.exports = function withOptionalPortrait(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const features = (manifest['uses-feature'] ?? []).filter(
      (feature) => feature.$['android:name'] !== PORTRAIT,
    );
    features.push({ $: { 'android:name': PORTRAIT, 'android:required': 'false' } });
    manifest['uses-feature'] = features;
    return mod;
  });
};
