# Trackly public release checklist

## Done in repo
- [x] Bundle ID / package: `com.aniruthreddy.trackly`, v1.0.0, build 1 / versionCode 1
- [x] `eas.json` development / preview / production (Android AAB, iOS)
- [x] Icon, adaptive icon, splash (`node scripts/generate_assets.js` regenerates; auto-runs on prestart/EAS)
- [x] Privacy policy, terms, store listing (`docs/`)
- [x] Persistent DB support: Postgres via `DATABASE_URL` (Supabase/
      Neon), SQLite `/tmp` fallback, hashed session ids, Fernet
      token encryption via `TOKEN_ENCRYPTION_KEY` (Gmail stays off if
      DB set without it), tables auto-created, minimal health
- [x] Hardening: sliding-window rate limits (IP+session+endpoint,
      DB-backed), tracking cache/dedupe/quota guard, request-size
      caps, validation, scanner blocking, locked CORS, security
      headers, generic errors, session-scoped parcels, hashed-IP
      audit log, secret-scan script (`npm run check:secrets`)
- [x] Privacy in app: policy/terms screens, Export my data (JSON
      share), Delete my data (revoke + server + device), support row
- [x] 120Hz: ProMotion plist + config plugin, Hermes + New Architecture,
      memoized cards, native-driver animations, tuned FlatList
- [x] iPhone Duo / foldable / tablet: responsive 2-column wide layout,
      landscape allowed, Dynamic Island/notch safe areas
- [x] Native ios/ + android/ folders committed (binaries regenerated
      by one-time `npx expo prebuild --platform all --no-install`)
- [x] Hourly courier refresh, change-only updates, private local
      notifications (hide-details default, quiet hours)
- [x] User isolation + IDOR tests, session rotation on login
- [x] Trackly AI on-device delivery/delay prediction (no external AI)
- [x] Support: Discord linked; WhatsApp link still to add
- [x] Liquid Glass toggle, 10 accent colours, AMOLED

## Launch verdict (audited 2026-12-24)
Code-complete for a closed beta / manual-tracking launch. NOT ready
for public store launch until the account steps + blockers below are
done. Live backend verified: health ok, gmailConfigured true,
persistent FALSE (Supabase env not added yet), docs/openapi 404,
security headers present, unauthenticated parcels 401.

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
- **Persistent backend DB (code done, account step left):** create a
  free Supabase project → **Connect → Transaction pooler** URI
  (port 6543) → paste only into Vercel env vars as `DATABASE_URL`,
  plus a generated `TOKEN_ENCRYPTION_KEY` (required: Gmail stays off
  without it once the DB is set; command in README) → redeploy →
  verify `/api/health` shows `"persistent":true,"gmailConfigured":true`.
  Exact steps: README "Persistent database FREE with Supabase".
  Never paste either value in chat/git/app.
- Test on real devices: preview build on iPhone (ProMotion 120Hz),
  Android 120Hz, foldable/Duo-size emulator unfolded + landscape.

- **App attestation (optional, later):** Play Integrity (Android) /
  App Attest (iOS) can prove requests come from the real app, but
  need store accounts + native config + server verification. Not
  faked in code; rate limits + cache are the current defence. Add
  before scaling paid provider quotas.
- **WAF/CDN:** consider Cloudflare/Vercel firewall rules + alerts on
  429 spikes before public launch; rotate any secret ever pasted in
  chat, and delete the older Google client secret once Gmail is
  verified with the new one.
