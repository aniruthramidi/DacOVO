# Trackly public release checklist

## Done in repo
- [x] Bundle ID / package: `com.aniruthreddy.trackly`, v1.0.0, build 1 / versionCode 1
- [x] `eas.json` development / preview / production (Android AAB, iOS)
- [x] Icon, adaptive icon, splash (`node scripts/generate_assets.js` regenerates; auto-runs on prestart/EAS)
- [x] Privacy policy, terms, store listing (`docs/`)
- [x] 120Hz: ProMotion plist + config plugin, Hermes + New Architecture,
      memoized cards, native-driver animations, tuned FlatList
- [x] iPhone Duo / foldable / tablet: responsive 2-column wide layout,
      landscape allowed, Dynamic Island/notch safe areas

## Accounts only you can do (exact steps)
1. Expo (free): `npm i -g eas-cli && eas login && eas init`
   → replaces `extra.eas.projectId` placeholder in app.json.
2. Apple Developer Program: $99/year at developer.apple.com → then
   `eas build --profile production --platform ios` (EAS manages certs),
   create app in App Store Connect, put its numeric ID in eas.json
   `submit.production.ios.ascAppId`, `eas submit --platform ios`.
3. Google Play Console: $25 one-time at play.google.com/console → create
   app `com.aniruthreddy.trackly`, upload first AAB manually once
   (`eas build --profile production --platform android`), then
   `eas submit --platform android` works with a service-account key.
4. Host privacy policy at a public URL + real support email; replace
   `REPLACE_WITH_SUPPORT_EMAIL` in docs. Required by both stores.
5. Screenshots: iPhone 6.9" + 6.5", iPad 13" (tablet support on),
   Android phone + 7"/10" tablet. Capture Home, parcel detail, Gmail
   review, Settings from a preview build.
6. Store forms: App Privacy / Data safety (email address if Gmail
   connected, tracking IDs; no ads/tracking), age rating, export
   compliance (already declared non-exempt-encryption = false).

## Blockers before public launch (important)
- **Gmail restricted scope:** `gmail.readonly` is a Google restricted
  scope. Public users need Google OAuth verification + annual CASA
  security assessment (can cost money / take weeks). Until verified,
  only test users added in Google Cloud Console can connect Gmail.
  Options: launch manual-tracking first, Gmail as "beta", or start
  verification early at console.cloud.google.com → OAuth consent screen.
- **Persistent backend DB:** backend currently keeps Gmail sessions in
  ephemeral `/tmp` on Vercel — users may need to reconnect after cold
  starts. Move sessions to Supabase/Postgres before public launch.
- Test on real devices: preview build on iPhone (ProMotion 120Hz),
  Android 120Hz, foldable/Duo-size emulator unfolded + landscape.
