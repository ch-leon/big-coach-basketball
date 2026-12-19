// capacitor.config.ts — the native Android and iPhone wraps around the Vite build (#89,
// first slice: a sideloadable test APK, docs/android-test-build.md; the iPhone shell,
// docs/ios-test-build.md and docs/specs/ios.md). `npm run build:android` builds dist/ with
// base '/' and no service worker (NRL_NATIVE=1, vite.config.ts); `npx cap sync android`
// copies it into android/; CI builds the debug APK (.github/workflows/android-apk.yml).
// `npm run build:ios` is the same build marked as the iPhone app (NRL_PLATFORM=ios,
// src/platform.ts), and `npx cap sync ios` copies it into ios/.
//
// The iPhone app does not use the id and name below: its bundle id
// (au.com.supercooked.bigrugbycoach.dev while on the free Apple ID) and its name
// (Big Coach) are set in the Xcode project, ios/App/App.xcodeproj and ios/App/App/Info.plist.
//
// The Android app id and name below are final (#940; name "Big Coach", Leon 11 Dec 2026).
// Changing appId later makes a different app on the phone
// (a fresh install, so a tester's saves don't carry over). After changing either,
// run `npx cap sync android` and update android/app/build.gradle (applicationId) and
// android/app/src/main/res/values/strings.xml to match (the debug test APK name is in
// android/app/src/debug/res/values/strings.xml).

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'au.straightcooked.bigrugbycoach', // DECISION (Leon): the Play Store id (#940)
  appName: 'Big Coach', // DECISION (Leon, 11 Dec 2026): the Android app name (the debug test APK shows "Big Coach (Test)", android/app/src/debug)
  webDir: 'dist',
  // The WebView's colour until the first paint: ink (BRAND.colors.app, SuperCOOKED §2), not
  // white (#622). A literal because the Capacitor CLI loads this file without the app's
  // TypeScript; tests/brand.test.ts pins it to the brand.
  backgroundColor: '#05070d',
  // Android links system Back and Play updates. The save mirror and share sheet stay iOS-only.
  android: {
    includePlugins: ['@capacitor/app', '@capawesome/capacitor-app-update'],
  },
  plugins: {
    App: { disableBackButtonHandler: true }, // enabled while the game can handle Back
    SystemBars: {
      // Full screen: no status bar or nav bar (a swipe from the edge shows them for a moment).
      // This hides them once, at launch; MainActivity.java hides them again whenever the game
      // gets the window back, or a swipe or another app brought them back for good (#1633).
      // On iPhone the same setting hides the status bar and dims the home bar.
      hidden: true,
      // index.html asks for viewport-fit=cover, so the game runs edge to edge and
      // env(safe-area-inset-*) carries the notch / camera cutout, which dom.ts reads
      // into --nrl-safe-t/r/b/l (#347). 'css' also fixes those insets on WebViews
      // older than Chromium 140.
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
  },
  ios: {
    includePlugins: ['@capacitor/filesystem', '@capacitor/share'],
    // The game is one screen that never scrolls: no rubber-band bounce in the web view.
    scrollEnabled: false,
  },
};

export default config;
