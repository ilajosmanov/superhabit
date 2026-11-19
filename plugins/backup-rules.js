const fs = require('node:fs');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const CLOUD = `
    <include domain="sharedpref" path="."/>
    <exclude domain="sharedpref" path="SecureStore"/>
    <include domain="file" path="SQLite/"/>`;
const TRANSFER = `
    <include domain="sharedpref" path="."/>
    <exclude domain="sharedpref" path="SecureStore"/>
    <include domain="file" path="."/>`;

const LEGACY_TRANSFER = `
    <include domain="file" path="." requireFlags="deviceToDeviceTransfer"/>`;

const RULES = {
  'xml/backup_rules.xml': `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>${CLOUD}
</full-backup-content>
`,
  'xml-v28/backup_rules.xml': `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>${CLOUD}${LEGACY_TRANSFER}
</full-backup-content>
`,
  'xml/data_extraction_rules.xml': `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>${CLOUD}
  </cloud-backup>
  <device-transfer>${TRANSFER}
  </device-transfer>
</data-extraction-rules>
`,
};

module.exports = function withBackupRules(config) {
  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const res = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res');
      for (const [name, xml] of Object.entries(RULES)) {
        fs.mkdirSync(path.dirname(path.join(res, name)), { recursive: true });
        fs.writeFileSync(path.join(res, name), xml);
      }
      return mod;
    },
  ]);
  return withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    app.$['android:fullBackupContent'] = '@xml/backup_rules';
    app.$['android:dataExtractionRules'] = '@xml/data_extraction_rules';
    return mod;
  });
};
