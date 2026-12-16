// The app is always dark. Without this, a phone in light mode gets a white
// button bar under it: React Native picks the bar's colour from the phone's
// setting, and Android adds its own pale strip behind the buttons.
const { withAndroidStyles, withMainApplication, AndroidConfig } = require('expo/config-plugins');

const IMPORT = 'import androidx.appcompat.app.AppCompatDelegate';
const CALL = 'AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_YES)';

module.exports = function withDarkSystemBars(config) {
  config = withAndroidStyles(config, (c) => {
    const parent = AndroidConfig.Styles.getAppThemeGroup();
    for (const [name, value] of [
      ['android:enforceNavigationBarContrast', 'false'],
      ['android:windowLightNavigationBar', 'false'],
    ]) {
      c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, { add: true, parent, name, value });
    }
    return c;
  });
  return withMainApplication(config, (c) => {
    let text = c.modResults.contents;
    if (!text.includes(IMPORT)) text = text.replace('import android.content.res.Configuration', `import android.content.res.Configuration\n${IMPORT}`);
    if (!text.includes(CALL)) text = text.replace('super.onCreate()', `super.onCreate()\n    ${CALL}`);
    c.modResults.contents = text;
    return c;
  });
};
