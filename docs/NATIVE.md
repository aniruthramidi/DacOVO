# Native iOS + Android folders

Xkargo is one Expo React Native codebase (`src/`, `app.json`) with the
generated native projects committed in distinct folders at the repo root:

- `ios/` — Xcode project (`ios/Trackly.xcodeproj`, bundle ID
  `com.aniruthreddy.trackly`, iPhone + iPad, ProMotion 120Hz via
  `CADisableMinimumFrameDurationOnPhone` in `ios/Trackly/Info.plist`)
- `android/` — Gradle project (package `com.aniruthreddy.trackly`,
  Hermes + New Architecture on)

Display name is **Xkargo** (`app.json`, Android `app_name`, iOS
`CFBundleDisplayName`); the native target/folder names, bundle/package
ID, URL scheme and storage keys intentionally still say `trackly` so
existing installs, sessions and saved parcels keep working.

## One-time setup on a fresh clone (Mac)

Binary files (app icons, splash images, `gradle-wrapper.jar`,
`debug.keystore`) are not stored in git. Regenerate them once — this also
re-syncs the native folders with `app.json` and the config plugins:

```bash
cd ~/Downloads/Trackly
npm install --legacy-peer-deps
node scripts/generate_assets.js
npx expo prebuild --platform all --no-install
```

## iOS (Xcode)

```bash
cd ios && pod install && cd ..
open ios/Trackly.xcworkspace
```

Always open the `.xcworkspace` (created by `pod install`), not the
`.xcodeproj`. Pick a simulator or your iPhone and press Run. From the
terminal, `npm run ios` (expo run:ios) does the same.

## Android (Android Studio)

Open Android Studio → Open → select the `android/` folder, let Gradle
sync finish, then Run. From the terminal, `npm run android`
(expo run:android) does the same. A JDK 17+ and the Android SDK are
required; Android Studio installs both.

## Rules

- Change native config in `app.json` / `plugins/` first, then re-run
  `npx expo prebuild --platform all --no-install` so `ios/` and
  `android/` stay in sync. Hand-edits inside `ios/`/`android/` that are
  not mirrored in config will be overwritten by the next prebuild.
- Never commit `ios/Pods/`, `ios/build/`, `android/.gradle/`,
  `android/app/build/`, keystores, or certificates — they are gitignored.
  Release signing is managed by EAS, not local keystores.
- EAS builds (`eas.json`) use these committed native folders as-is
  (bare workflow); `eas-build-post-install` regenerates the icon/splash
  assets before building.
