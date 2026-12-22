# Android test build (sideload APK)

A way to put the game on an Android phone as a real app, for play-testing, without a
Play Store listing, an account, or any payment. It plays exactly like the web build,
with saves kept locally on that phone. This is the first slice of
[#89](https://github.com/ch-leon/nrl-sim/issues/89) — Android only, test build only.

The app is wrapped with [Capacitor](https://capacitorjs.com/): the same Vite build the
website uses, inside a thin native shell. The web/PWA build and the GitHub Pages deploy
are unchanged.

> **Identity.** The app id is `au.straightcooked.bigrugbycoach` (see `capacitor.config.ts`;
> it moved from the placeholder `au.supercooked.nrlsim.test` in #940, so an old test
> install is a *different* app: install fresh, saves don't carry over). The debug test APK
> installs as `au.straightcooked.bigrugbycoach.test`, so it sits beside the Play build
> instead of clashing with its signature. The app is called **Big Coach** on the home
> screen (Leon, 11 Dec 2026); the debug test APK shows **Big Coach (Test)**
> (`android/app/src/debug/res/values/strings.xml`) so the two are easy to tell apart.

## Build it

### From GitHub (no tools needed)

1. Go to **Actions → “Android test APK”**.
2. Click **Run workflow**, pick a branch, **Run workflow**.
3. When it finishes (a few minutes), the APK is in two places:
   - the run's **Artifacts** section, as `nrl-sim-test-apk` (a zip containing the APK), and
   - the **`android-test-latest`** release, as `nrl-sim-test.apk` — a stable link that
     always points at the newest build. This is the easiest one to send to a tester.
     Every push to `main` and every manual run replaces that asset.

On pull requests it runs **only when the Android side changes**: `android/**`,
`capacitor.config.ts`, or the two Android workflows (`android-apk.yml`, `android-aab.yml`).
Those PR runs build the APK, check the (unsigned) Play release bundle builds, and upload the
artifact, but do **not** touch the release. Pull requests that only change the game (`src/`,
Vite config, `package.json`, scripts) skip the Android build to keep PRs quick; the push to
`main` after merging still builds the APK, so anything that breaks it shows up there.

### Locally

Needs Node 22, JDK 21, and the Android SDK (platform 36, build-tools 36, platform-tools)
with `ANDROID_HOME`/`local.properties` pointing at it.

```bash
npm ci
npm run build:android        # Vite build (native config: base '/', no service worker, obfuscated)
npx cap sync android         # copy the build into the native project
./android/gradlew -p android assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

### Check launch and Continue

The **Android launch and Continue** workflow runs the instrumentation test on a fresh
Android 16 (API 36) emulator for Android project changes and on demand. It opens the
Big Coach title, starts a named club, stops and destroys the activity, then launches a
new WebView and continues the same club to league selection. The debug build is shrunk
with R8 like release, but the test APK expects shared libraries (Kotlin stdlib, AndroidX
lifecycle, tracing, concurrent futures) to come from the app APK, so the debug build type
alone adds `android/app/debug-test-keep-rules.pro` to keep them (#1481). Force-stopping the app,
restarting the phone and checking performance on a physical device need separate tests.

To repeat the check locally, build and sync the web app as above and boot a fresh,
disposable Android emulator with no other device connected. Gradle installs and
uninstalls the debug APK during the check, which can erase its app data.

```bash
./android/gradlew -p android testDebugUnitTest connectedDebugAndroidTest
```

### Measure frame times on a phone

`npm run device:perf` (`scripts/android-device-perf.mjs`, #1708) measures the test APK on a
real phone plugged in over USB, with no CPU throttling: the phone is the load. It starts the
app, reaches its WebView through Chrome DevTools Protocol (a debuggable build allows it),
reloads the game with `?e2e`, makes a club, plays the weeks to the first fixture, and samples
`requestAnimationFrame` intervals on the grounds (10 s idle) and in the live match at ×1 and ×2
(30 s each). It reports mean fps, p50/p95/max frame interval, frames over 33 and 50 ms and
long tasks per window, beside the display's refresh mode, the WebGL renderer, the phone,
Android and WebView versions, the build label, and battery temperature and thermal status.

```bash
gh release download android-test-latest -R ch-leon/nrl-sim -p nrl-sim-test.apk -D /tmp/apk
npm run device:perf -- --serial <serial> --apk /tmp/apk/nrl-sim-test.apk   # install, then measure
npm run device:perf -- --serial <serial> --profile                         # + CPU profiles
```

The serial comes from `adb devices` (or `ANDROID_SERIAL`); every adb call names it, so an
emulator plugged in alongside is never touched. The phone must be authorised for USB
debugging, unlocked with the screen on, and held sideways. The test APK is a commercial build,
so the script sets the local test store to the full game (what its Buy does; no charge). The
app's saves are copied out before the run and put back after it with the app stopped, so a
tester's careers survive. Results go to `e2e-output/device-perf/<serial>-<time>/`
(`result.json`, `report.md`, screen captures, `*.cpuprofile` with `--profile`). Heat changes
the numbers: compare runs at a similar battery temperature, and say which.

## Install it (for a tester)

1. Copy `nrl-sim-test.apk` to the phone (download link, email, cable, or a file share).
2. Open it with the phone's **Files** app. Android will say installs from this source are
   blocked — tap **Settings**, turn on **Allow from this source** (sometimes called
   *Install unknown apps*), then go back.
3. Tap **Install**, then **Open**. The game launches in landscape, full screen.

### Updating to a newer build

Because this is a **debug**-signed test build, the signing key can differ between builds.
If Android refuses to install over an existing copy (“app not installed” / signature
mismatch), **uninstall the old one first, then install the new APK**. Uninstalling clears
that phone's saves (see below).

## Saves

Saves live **only on that phone**, in the app's local storage, and persist across app
restarts. They are **lost if the app is uninstalled** (including an uninstall needed to
update, above). There is no cloud save and no account — this is a local-only test build.

## What the native build does differently

- **Either way up, full screen.** The menus work upright (#350): the app turns with the phone
  (`android:screenOrientation="fullSensor"`), and the live match and the grounds ask for it to
  be turned sideways, as on the web (`src/ui/orientation.ts`). It runs edge-to-edge with the
  status and navigation bars hidden (`SystemBars` in `capacitor.config.ts`). Safe-area
  insets (notch / camera cutout) are handled the same way as the web build — the WebView
  fills them with `env(safe-area-inset-*)`, which the UI already reads into
  `--nrl-safe-*` (#347).
- **No service worker.** The PWA service worker is turned off inside the app
  (`vite.config.ts`, and `src/fx/pwa.ts` skips registration), so a stale web cache can
  never shadow the bundled build.
- **Commercial, with a test store.** The APK workflow sets `VITE_COMMERCIAL=1` (Leon,
  18 Dec 2026), so a fresh install plays as a player's will: Grand Final Week, the demo
  and the paywall. Buying goes through the local test store and charges nothing; Developer
  settings' "Reset prologue & test purchase" undoes it. A local `npm run build:android`
  without the variable, the launch check (`android-launch.yml`) and the Play bundle
  (`android-aab.yml`) stay non-commercial.
- **Icon and splash** come from Leon's pitch art (`src/art/appIcon.png`), fitted by
  `scripts/gen-icons.mjs`: the launcher icons, and Android 12's splash, which is the app
  colour with the adaptive icon's pitch.
- **Developer settings is in Settings**, same as the web build, until
  `VITE_DEV_SETTINGS=0`. Nothing on that page is on until a tester turns it on,
  and a normal career is unchanged. Before launch, set the switch off or remove
  the page.

## A note on obfuscation (not real protection)

The JavaScript shipped in the APK is run through
[`javascript-obfuscator`](https://github.com/javascript-obfuscator/javascript-obfuscator)
(`scripts/obfuscate-dist.mjs`, APK and iPhone builds only — the web and Pages builds keep
readable bundles). It renames identifiers everywhere, and in the off-thread Worker chunks
it also hides string literals, so the bundle can't be read at a glance once it's pulled
out of the APK. Combined with Android R8/resource shrinking on the native shell, this
**deters casual inspection only — it is not real protection.** A determined person can
still recover the logic. No source maps ship in the APK.

Settings are deliberately moderate (no control-flow flattening or dead-code injection).
Only the Worker chunks (the match engine and art generator, picked out by name:
`matchWorker-*.js`, `artWorker-*.js`) get a string array, base64-encoded. The main-thread
chunks (the index chunk with Phaser and the UI, and the chunks loaded on demand such as
the Guide and the Match Lab) get **no string array** (#1708). A string array turns every
hot property read in the render loop (Phaser's sprite batching, the player painters) into
a lookup call; on a phone-sized screen it cost about 2× main-thread CPU in a live match.
The inline stride worker of the player art (`strideWorker.ts?worker&inline`) is not a
separate file: it sits in the index chunk as one base64 string literal. That literal now
stays where the bundler put it; before, it was moved into the plain string array, which
hid nothing more.

Measured on 20 Dec 2026 on one Mac (Chromium 141, ANGLE Metal on Apple M5, 998×448 at
DPR 3, 120 Hz, CPU throttled ×4), the same native build obfuscated with the old settings
(string array on every chunk) and the new ones, two 15 s windows per speed:

| Live match, CPU ×4 | String array everywhere | Workers only (now) |
|---|---:|---:|
| Mean fps, ×1 | 36–40 | 84–104 |
| Mean fps, ×2 | 45–46 | 83–95 |
| p95 frame (ms), ×1 / ×2 | 59–67 / 59 | 17–25 / 25–26 |
| Frames over 33 ms in 15 s, ×1 / ×2 | 197–207 / 161–163 | 5–6 / 9–19 |

The APK's JavaScript grows about **+19%** with these settings (4565 → 5415 KiB
uncompressed over 20 chunks; the index chunk 3872 → 4499 KiB), against +30% (5954 KiB)
with a string array everywhere. It compresses inside the APK's zip.

The nightly QA `perf` job now measures this build too (#1708). After the web budget it
runs `npm run e2e:perf -- --native --budget`: the same `NRL_NATIVE=1` build, obfuscated by
`scripts/obfuscate-dist.mjs` as here, served and played at CPU ×4, 844×390, at ×4, ×2 and ×1.
It fails when the p95 frame at ×2 or ×1 goes over its row in `scripts/perf-budget.json`
(`native.budgets`), or when a window's mean frame is too far behind the web build's in the
same job. On the hosted runner, which draws with software WebGL, main before the fix
(11e512eaf) was 1.6–2.0 times slower than its web build and went over at least three of the
five native rows in each of four runs; the build now matches the web build (0.96–1.10).
`device:perf` (above) is the check on a real phone.

## Play Store bundle (closed testing)

`.github/workflows/android-aab.yml` builds the signed Android App Bundle for the Play
Console (#940). It does **not** run on every push to `main` any more, only when asked:

- **By hand:** Actions → **“Android release bundle (Play)”** → **Run workflow** (on `main`,
  optionally with a `version_code`) → **Run workflow**. This is the usual way to get a new
  bundle for the closed test.
- **A release tag:** pushing a `vX.Y.Z` tag (the same tags that deploy prod,
  docs/deployment.md) builds a bundle from that tag's exact commit.

- **Closed-test switch.** Tick **closed_test** (and set `version_code`; the run fails
  without one) for a free build with no analytics and no Developer settings. It sets
  `NRL_CLOSED_TEST=1` for the web build, which only takes effect together with `NRL_NATIVE=1`:
  PostHog, the commercial lock and web checkout are off, and a step fails the run if the
  PostHog client chunk is in `dist`. Unticked, the bundle is the normal one.

Either way it uploads `big-coach-play.aab` as the `nrl-sim-play-aab` artifact on the run
page: download it (a zip), unzip it, and drag the `.aab` into the Play Console release. The bundle is signed with the **upload key**
(Play App Signing re-signs it for users).

- **Version.** versionName is the tag without its `v` on a tag run (`v1.2.3` → `1.2.3`),
  else `0.1.0`. versionCode is the dispatch input `version_code`, else the workflow's run
  number, so it rises on every run, manual or tag (Play rejects a repeated one). The first
  run was versionCode 1 and builds 1–3 came from pushes to `main` before this change, so the
  next run is 4 or higher. A "Re-run" of a run reuses its run number, so after uploading a
  bundle, dispatch with a higher `version_code` instead of re-running it. The non-tag
  versionName is set in the workflow's "Set the version name" step, so a manual run after a
  tagged one shows `0.1.0` again (Play accepts that; only versionCode must rise). A
  suffixed tag such as `v1.1.0-rc.1` fails the run and builds nothing.
- **Capacitor or build-config changes.** PRs that only bump `@capacitor/*` in
  `package.json`, or change `vite.config.ts`, don't run the Android check (a PR that changes
  `scripts/obfuscate-dist.mjs` does, #1708). Before merging, check out the PR branch locally and follow [Locally](#locally)
  to build the debug APK. Then run `./android/gradlew -p android bundleRelease` without
  upload-key environment variables or Gradle signing properties configured to check the
  unsigned bundle. These local checks do not publish either build.
- **Secrets** (repo secrets, names only): `ANDROID_UPLOAD_KEYSTORE_BASE64`,
  `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`,
  `ANDROID_UPLOAD_KEY_PASSWORD`. Optional `POSTHOG_PROJECT_TOKEN` (a public `phc_` token)
  turns analytics on for the build.
- **No secrets, no problem for Gradle.** `./android/gradlew -p android bundleRelease`
  builds an unsigned bundle without them, and the debug APK flow never signs with the
  upload key. Locally, set `ANDROID_UPLOAD_KEYSTORE_FILE` plus the three other variables
  (or the gradle properties `uploadKeystoreFile`, `uploadKeystorePassword`,
  `uploadKeyAlias`, `uploadKeyPassword`) to sign.
- **Keys are never committed** (`*.jks` and `*.keystore` are gitignored). Losing the
  upload key is recoverable: Play lets the owner register a new upload key.
