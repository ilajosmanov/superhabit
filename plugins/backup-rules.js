const fs = require('node:fs');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];
const NOTHING = [...DOMAINS, ...DOMAINS.slice(0, 4).map((domain) => `device_${domain}`)]
  .map((domain) => `\n    <exclude domain="${domain}" path="."/>`)
  .join('');

const RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>${NOTHING}
  </cloud-backup>
  <device-transfer>${NOTHING}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = function withBackupRules(config) {
  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const file = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/res/xml/data_extraction_rules.xml',
      );
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, RULES);
      return mod;
    },
  ]);
  return withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    app.$['android:dataExtractionRules'] = '@xml/data_extraction_rules';
    return mod;
  });
};
