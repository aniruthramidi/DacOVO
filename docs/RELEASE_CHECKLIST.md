# Dacovo public release checklist

## Done in repo
- [x] Bundle ID / package: `com.aniruthreddy.trackly`, v1.3.0, iOS build 4 / Android versionCode 4 (repo: aniruthramidi/DacOVO)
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
- [x] Dacovo AI on-device delivery/delay prediction (no external AI)
- [x] Support: Telegram (https://t.me/+RLMlovFLmLswMDZl), Discord and email aniruthreddy1@gmail.com linked in-app (no WhatsApp support)
- [x] always-on Liquid Glass, 10 accent colours, AMOLED

- [x] Free distribution prep: PWA (manifest/icons/service worker,
      `public/`, `src/app/+html.tsx`, root `vercel.json`), web
      guards (alerts, notifications/background, export download),
      backend CORS allows PWA Gmail headers, `docs/FREE_RELEASE.md`
      (GitHub APK, Amazon, Samsung, itch.io) and F-Droid metadata
      draft (blocked on open-source licence choice)

## Audit fixes (2026-12-25)
- [x] Password reset via expiring single-use email link (hashed
      token server-side, generic response, sessions revoked on reset;
      recovery-code endpoints kept as hidden backend compat)
- [ ] Configure Resend or SMTP in backend env + verify
      /api/health emailResetConfigured:true and a real reset email
- [x] OTP vault: SecureStore native; AES-GCM encrypted on web/PWA
      with plaintext migration + warning; refuses plaintext fallback
- [x] Share links: allowlist payload (no OTP/COD/address/phone/order
      ID) + anyone-with-link warning in UI
- [x] `RECORD_AUDIO` removed (voice add is web speech only)
- [x] Backend deps pinned (Python 3.9-compatible ranges)
- [x] Frontend smoke tests: `npm run test:smoke`
- [x] Accessibility labels on repeated controls
      (account/delivery/family/shipping)
- [ ] External, not code: Gmail verification/CASA, fresh v1.3.0
      APK/IPA + device test, Shiprocket/Ship24/LastScanned keys in
      backend Production env, store accounts/forms

## Launch verdict (audited 2026-12-24, free route chosen same day; re-audited 2026-12-25)
Code-complete for a closed beta / manual-tracking launch. Free
route: GitHub Releases APK + Amazon/Samsung/itch.io + PWA (iPhone
is PWA-only) — **Play/App Store fees are no longer required**; the
paid-store steps below are optional/future only. Exact free steps:
`docs/FREE_RELEASE.md`.

## Accounts only you can do (free route, exact steps in FREE_RELEASE.md)
1. Expo (free): `npm i -g eas-cli && eas login && eas init`
   → replaces `extra.eas.projectId` placeholder in app.json, then
   `eas build --platform android --profile preview` for the APK
   (keep the same EAS signing key for every release).
2. GitHub Release `v1.4.0` with fresh `Dacovo.apk`/`Dacovo.ipa` attached (current downloadable native assets are v1.1.0).
3. PWA: second Vercel project (root `.`, root `vercel.json` builds
   `dist/`), then set `CORS_ORIGINS=https://<pwa-domain>` on the
   backend Vercel project and redeploy it. Privacy URL becomes
   `https://<pwa-domain>/privacy.html`.
4. [x] Support email `aniruthreddy1@gmail.com` in docs +
   `public/privacy.html`/`terms.html` + in-app legal text.
   Required by Amazon/Samsung forms.
5. Amazon Appstore + Samsung Galaxy Store free seller accounts;
   submit the same APK + listing pack (copy in
   `docs/STORE_LISTING.md`, icon `public/icons/icon-512.png`,
   4-6 phone screenshots: Home, parcel detail, Gmail review,
   Settings).
6. itch.io free project with the same APK. F-Droid/IzzyOnDroid:
   blocked until you choose an open-source licence (draft in
   `docs/FDROID_METADATA_DRAFT.yml`); licence not changed.
7. Optional/future paid stores: Apple Developer $99/year and Play
   Console $25 are NOT required for this launch.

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

## v1.4.0 setup checklist
- [ ] Backend Production env: `CRON_SECRET` (Gmail cron), VAPID keys
      (Web Push), Expo/APNs/FCM credentials (native push sending),
      Resend/SMTP (email reset), Shiprocket/Ship24/LastScanned keys.
      Values only in Vercel env — never chat/git/app.
- [ ] Redeploy backend (cron in `backend/vercel.json`) + PWA; verify
      `/api/health` booleans and onboarding footer on desktop/mobile.
- [ ] Fresh native build for Android shortcuts/auto-import and iOS
      widget/Live Activity/watch targets (docs/DEVICES.md).
- [ ] Device-test More search, parcel tools, cloud sync merge,
      Gmail review queue, CSV preview, gift-hide, offline queue.
