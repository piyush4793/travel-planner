import type { CapacitorConfig } from "@capacitor/cli";

// appId becomes PERMANENT on the first Google Play upload and must match
// android/app/build.gradle (checked by src/test/core/release/androidConfig.test.ts).
const config: CapacitorConfig = {
  appId: "io.github.piyush4793.roamwise",
  appName: "Roamwise",
  // Built by `npm run build:android` (relative asset URLs, Android release flags).
  webDir: "dist-native",
  server: {
    // Saved trips live in this origin's WebView storage: changing the scheme or
    // hostname after release would hide every traveller's data.
    androidScheme: "https",
    hostname: "localhost",
    errorPath: "native-webview-error.html",
  },
  android: {
    // Native sharing, map workers and private backups need a modern WebView.
    minWebViewVersion: 109,
  },
  plugins: {
    // MainActivity owns the safe WebView bounds. Capacitor's "native" mode still
    // passes bars through on WebView 140+ when viewport-fit=cover is present.
    SystemBars: { insetsHandling: "disable" },
  },
};

export default config;
