# Changelog

All notable changes to Dacovo are listed here, newest first.

## v1.4.0 — Unreleased (PWA testing)

- **Pure-library hardening + CI** — scan extraction no longer invents
  tracking IDs from URL query words (`?awb=DELIVERY`), keeps IDs after
  a colon prefix or inside a sentence, and rejects over-long tokens
  instead of truncating them; impossible ETA dates ("31 Feb") are
  rejected instead of rolling into a different day; the on-device
  shipping estimator mirrors the backend limits (100 kg / 300 cm /
  known parcel type) instead of emitting NaN prices; city suggestion
  limits, courier suggestion and notification text tolerate blank or
  nullish fields. Unit tests grew 11 → 25 (`npm test`, plus the
  25-check smoke suite), and GitHub Actions now runs both suites and
  the secret scan on every push to `main` and pull request
  (`.github/workflows/test.yml`).

- **New Dacovo logo** — white courier holding a parcel + script
  wordmark, vectorised to true SVG paths (no embedded raster):
  `assets/dacovo-logo.svg` (full), `assets/dacovo-mark.svg` /
  `assets/icon.svg` (icon-only mark), `public/favicon.svg` web
  favicon. App icon, adaptive icon, splash (full logo), PWA icons
  and notification icon regenerated from it; drawer, onboarding,
  share and reset screens use the courier mark (white on dark,
  black on light) instead of the cyan cube.

- **Expo native crash fixed** — drawer Escape-key listener now
  requires web + `window.addEventListener` (Hermes defines a
  `window` global without DOM methods, so the old typeof check
  crashed on iPhone/Android). Audited all window/document/
  navigator/storage uses; scan, web push, alert, share link and
  downloads hardened the same way.

- **Account/drawer spacing + icons** — sections stacked in one
  wrapper now get a 16pt gap (Your Dacovo/About no longer touch),
  page top padding is explicit, shared buttons/inputs compacted
  52→48pt, drawer rows compacted with fixed-width icon/chevron
  slots so icons centre on title+subtitle, Settings rows and
  Add/Estimate/Scan/Gmail primary buttons compacted to match.
  Big cube logo removed from the top of Account; intro text tight.
  Top-right profile icon removed everywhere; Account stays in the
  dock and drawer.

- **Onboarding footer clear of content** — step 4 dots no longer
  overlap the Open Import button; tall slides grow/scroll instead
  of shrinking under the footer, with scroll bottom padding and a
  solid padded footer bar on every slide.

- **Dock icons only** — text labels removed from the liquid-glass
  dock (accessibility labels kept); slimmer 60pt bar, clearance
  adjusted. Center "+" is always red with a contrast ring, active
  icons are filled/stronger, logo/drawer icon contrast raised,
  parcel + stat cards get visible shadows, and the top-right
  profile button gets invisible padding inset from the edge.
  Onboarding slide 1 route stops are evenly spaced clear of
  shop/home/cube, with evenly spaced feature rows.

- **Parcel menu sheet** — opaque solid (no liquid glass), floats above
  the dock so Cancel is never overlapped, and text selection /
  long-press callout disabled in the sheet and on parcel cards.
- **About version fixed** — About/drawer/Settings now read the version
  from app.json config (v1.4.0) instead of web Constants, which
  reported the Expo default 1.0.0 live.

- **Back/hamburger padding, Telegram support, About in Account** —
  back chevron (header/onboarding/parcel) and hamburger get invisible
  padding and sit clear of the screen edge (plain red "<", no circle).
  Support is Telegram + Discord + aniruthreddy1@gmail.com (tappable)
  in drawer/Settings/docs/legal/store copy; WhatsApp support removed
  (WhatsApp import/agent features unchanged). About moved under the
  Account category (drawer + Account hub), out of the drawer footer.

- **Liquid Glass always on** — Settings toggle removed; translucent
  blur surfaces and dock in every theme (AMOLED keeps pure-black
  background). No setting to turn it off.

- **Onboarding fills the screen** — every slide's blocks distribute
  top-to-bottom (no huge empty bottom); back is a plain red "<"
  chevron top-left on slides 2–4, Next/Finish full-width. Back
  everywhere is now just "<" with no circle/ring. The bottom dock is
  always liquid glass (translucent + real blur).

- **Terms + Privacy updated (25 Dec 2026)** — docs, in-app legal,
  hosted HTML and store copy synced for Gmail periodic review,
  Android notification auto-import, cloud sync, push, seller API/
  team/referral, local proof/warranty/OTP, share links, estimates/
  customs/carbon, draft-only booking/claim tools, no-charge Premium
  trial, export/deletion, India DPDP rights and support email
  aniruthreddy1@gmail.com. Gmail cron is daily for Vercel Hobby.

- **25 More tools, no Home clutter** — searchable Account → More hub
  and collapsed parcel-detail actions: Gmail periodic auto-import
  (cron endpoint + review queue, never auto-add), push registration
  (Web Push/native token store; sending needs provider credentials),
  account cloud sync, agent call/WhatsApp, OSM drop points/lockers,
  local proof photo/signature, expense/warranty vault, on-device
  delay explanation + complaint/slot/insurance drafts, refund
  tracker, on-device address-label QR, CSV import/export, seller
  dashboard + hashed API keys, Live Activity code, offline queue,
  referral, customs/carbon estimates, subscriptions, gift/hide-price,
  Siri/Google shortcuts code, watch companion code, team roles.
  See docs/RELEASE_NOTES_v1.4.0.md for honest external limits.
- **Onboarding footer** — fixed dock hidden during onboarding
  (overlay + replay) so dots/back/next are never covered.

## v1.3.0 — Unreleased (PWA testing)

- **Onboarding spacing** — every slide now uses one even rhythm
  (20pt between blocks, grouped headings); the theme/accent slide
  gets labelled Theme (even 2×2 grid) / Accent (5-per-row swatches)
  / Preview groups, and the message auto-import slide gets the same
  gaps with numbered Shortcut-guide rows. Scrolls cleanly on small
  screens; dots/back/next unchanged.

- **Email password reset** — Forgot password now emails an expiring
  (60 min default) single-use reset link (`/reset-password?token=…`);
  only the token's SHA-256 hash is stored, the request response is
  generic (no account oracle), and resetting revokes all sessions.
  Backend sends via Resend (`RESEND_API_KEY` + `MAIL_FROM`) or SMTP
  (`SMTP_HOST`/`SMTP_PORT`/`SMTP_USERNAME`/`SMTP_PASSWORD`/`SMTP_SSL`
  + `MAIL_FROM`) from env only; `/api/health` reports
  `emailResetConfigured`, and with no provider configured the app
  honestly says email reset isn't set up yet. Recovery-code UI
  removed; recovery-code endpoints remain as hidden backend compat.
- **Animated onboarding** — first-launch tour (persisted, skip/back
  with red accent/next/finish): welcome cube gliding a dashed route,
  Gmail auto-import setup, theme/accent picker with live preview,
  message auto-import (Android permission card / iPhone Shortcut
  guide). Replay from Settings → Replay onboarding.

- **Android SMS/WhatsApp auto-import (opt-in)** — native
  NotificationListenerService (SMS apps + WhatsApp only, off by
  default) with toggle + Notification-access deep link/status in
  Import and Settings; delivery-only gate (courier/AWB/COD/delivery
  OTP), personal/non-delivery messages ignored on-device, candidates
  queued ask-before-add with dedupe + scam guard, delivery OTPs to
  the encrypted vault, privacy disclosure in-app and in the privacy
  policy. Expo config plugin (`withAutoImport`) regenerates the
  native code on prebuild. iOS/PWA keep paste/share import with an
  explanation (Apple/WhatsApp block message access). Needs a fresh
  Android build; not available in Expo Go or the PWA.
- **Visible back buttons** — red-accent ring/arrow/dot back button in
  the header of every non-home route (accessible red per theme),
  falling back Home on direct entry/refresh; parcel "Back to parcels"
  matches.

- **UX pass (all screens)** — Home parcel search, tappable stat cards,
  filter counts (Shipped now includes ordered/exception), visible
  Refresh button, sticky bulk-action bar above the dock, undo after
  delete, proper bottom-sheet parcel menu (no web prompt); floating
  toast feedback above the dock for Import/Gmail/Shipping/Family/
  Delivery/Utilities so messages are never stranded off-screen;
  duplicate page titles removed; top-level navigation no longer stacks
  duplicates and Back falls back Home on direct entry; password
  show/hide eye; keyboard-avoiding forms; Add: clear button, autofocus,
  tappable courier suggestion, open-existing-parcel, picker close;
  Import: mode icons, stale results cleared, already-tracked marked,
  select all/clear, scam section only when relevant; Tools: confirm
  before removals, success feedback everywhere, duplicate family/
  return guards, stricter address + price-watch validation, re-rating
  replaces, show-all lists, collapsed empty calendar days, pickup
  drafts removable, OTP auto-hides, one free trial per device;
  Estimator: stale results cleared, numeric-only inputs, same-city
  guard, L/W/H dims, tappable COD row, Live/Estimate badge; Gmail:
  disconnect + skip confirmations, status-failure fallback, collapsed
  already-added, View-parcels toast; Account: tab switch clears
  password, Enter submits, copy recovery codes, confirm regenerate,
  sign-out feedback, Delete account moved last; Settings: fresh parcel
  count, tappable switch rows, dead WhatsApp row removed, clearer
  destructive labels; Parcel: copy tracking ID, no-scans/no-map empty
  states, auto-refresh indicator, pull-to-refresh, action hierarchy;
  Scan: Enter submits, camera frame guide, torch, blocked-permission
  settings link, unsupported-browser state; drawer Escape-to-close.

All 20 roadmap features are now in the app (estimator + scan landed in
v1.2.0; the remaining 18 below), plus accounts and a UI pass.

- **Navigation** — bottom dock (Home · Import · Add center, long-press
  Scan · Shipping · Account), account avatar top-right, features split
  into Home (tracking/import/shipping/delivery) and Account
  (profile/family/addresses/Premium/settings/utilities); parcel multi-select (Select → Select all → bulk
  delivered/share/delete). Tools is now small Utilities only.
- **Polish pass + fixed dock** — dock is now stationary on every route
  (fixed to the viewport on web, absolute on native, outside the
  navigation stack; scrolling, bounce, keyboard and page transitions
  cannot move it; only the public share page hides it), with dock
  clearance padding on every screen so nothing hides underneath and
  the drawer layered above it. Every feature audited: loading states
  (no empty-state flash on Home/parcel/account), shared Notice/Empty
  states, 44pt touch targets, accessibility labels/roles/live
  regions, reduce-motion support, error-red semantics and placeholder
  contrast in all themes, validation on account/address/OTP/compare,
  busy states on async buttons, filled-star ratings, emoji clutter
  removed, Add/Scan scrollable for small screens and keyboards.
- **Audit fixes** — password reset via one-time recovery codes (shown
  once at signup/regenerate/reset, hashed server-side, generic errors,
  sessions revoked on reset; no email reset link); OTP vault encrypted
  on web/PWA (AES-GCM, plaintext migrated + deleted, no plaintext
  fallback) with warning; share-link allowlist verified (no OTP/COD/
  address) + anyone-with-link warning; `RECORD_AUDIO` permission
  removed (voice add is web speech only); backend deps pinned
  (Python 3.9-compatible); frontend smoke tests (`npm run test:smoke`:
  import/scam/share/dock/select); contextual accessibility labels;
  README/docs links updated to DacOVO with honest feature limits.
- **Account deletion + password hashing** — Delete account is now
  visible in Account and Settings and requires your current password
  plus typing DELETE. Passwords are stored only as one-way salted
  PBKDF2-HMAC-SHA256 hashes (600k iterations, per-user salt, never
  plain text); sign-in re-hashes the entered password and
  constant-time compares it — a match grants a session, a mismatch
  is denied generically (access is never generated; recovery codes
  are the only reset path). Deletion removes the user, all sessions,
  recovery codes and Gmail tokens/server data, then continues as
  guest; parcels on the device stay.
- **City autocomplete** — typing a few letters in any city field
  (estimator From/To, compare couriers + book pickup, pincode
  serviceability, address-book city) suggests matching Indian cities
  with state + main pincode; tap to fill. Ranked matching: name
  prefix/contains, old names (bang → Bengaluru, bombay → Mumbai),
  state, pincode prefix and typo-tolerant fuzzy (hyderbad →
  Hyderabad). City list expanded 40 → 198 (frontend + backend
  mirror, so estimator/map recognise them too); pincode fields accept
  a city name and fill its pincode; address book fills an empty
  pincode from the picked city. Suggestions are inline (no overlay),
  so the fixed dock/keyboard stay clear.
- **Home declutter** — cramped quick-actions row removed (dock covers
  Import/Shipping/Account, Add long-press is Scan, estimator lives in
  Shipping, Delivery/Family in drawer/Account); slimmer filter chips,
  smaller account avatar.
- **Live Shiprocket rates** — estimator, compare, pickup draft and
  pincode serviceability use Shiprocket serviceability when both
  pincodes are given and `SHIPROCKET_EMAIL`/`SHIPROCKET_PASSWORD` are
  in backend env; any failure falls back to the labelled local
  estimate (never shown as live). Tracking fallback envs verified:
  `TRACE_API_KEY`, `SHIP24_API_KEY`, `LASTSCANNED_API_KEY`. Health
  reports configured booleans only.

### Import (ask before adding, always)
- **WhatsApp / SMS import** — paste a message; Dacovo extracts tracking
  ID, courier, COD amount and delivery OTP with an animated import
  glide, then you review and pick what to add. Dacovo never reads
  WhatsApp/SMS automatically.
- **Screenshot import** — pick a screenshot; on-device barcode/text
  detection where the browser supports it, paste-text fallback
  elsewhere. Images never leave the device.
- **Voice add** — speak the tracking ID (web speech recognition where
  available; typing fallback elsewhere).
- **Scam detector** — scores delivery messages for OTP/payment/link
  lures before you tap or pay.

### Delivery help & sharing
- **Share tracking link** — public page from the link itself, no app
  or account needed; **family sharing** (members + assign parcels);
  **COD reminder** (home banner + total to keep ready); **return
  pickup tracking**; **delivery calendar** (7 days) + **price watch**;
  **courier rating** from your delivered history; **address book**;
  **OTP vault** (masked, secure storage on native).

### Shipping
- **Pincode serviceability** by zone/courier/COD; **compare couriers**
  (estimator data, cheapest/fastest); **book pickup** saves a draft
  request — live booking needs a courier/aggregator account, so no
  fake booking is made.

### Platform
- **Sign up / sign in / guest** — email + password accounts (PBKDF2
  hashed passwords, hashed session tokens, rate-limited); guest mode
  keeps working fully offline-first.
- **Hindi / Telugu / Tamil** for key screens; **widget + Live
  Activity** snapshot with Android widget and iOS WidgetKit code;
  **Premium ₹99** plan UI with 7-day trial (store billing later — no
  fake payment).
- UI: one spacing scale + accent/black/white colour system across
  screens, flat SVG original logo in the drawer (not 3D), native-
  driver animations and screen transitions for a 120fps feel.
- App version 1.3.0 (Android versionCode 4, iOS build 4). Native
  rebuild needed for image-picker/secure-store/svg/widget.

## v1.2.0 — Unreleased (planned 2026-12-26)

In testing on the PWA; release planned tomorrow, not today.

### Rebrand

- **Xkargo is now Dacovo** — same app, same cyan cube logo, same
  tagline “Every parcel, tracked.” App/PWA/backend/docs renamed;
  technical identifiers (package/bundle ID, storage keys, URLs) kept
  so existing installs and saved parcels keep working.

### Shipping cost estimator

- New **Shipping estimator** (menu): from/to pincode or city, weight,
  optional size (volumetric weight), parcel type and COD toggle.
- Estimated price ranges + delivery days for Delhivery, Blue Dart,
  DTDC, Ekart, India Post, Xpressbees and Shadowfax, with
  **Cheapest** / **Fastest** badges.
- Transparent local rate model (distance zones + 500 g slabs) —
  clearly an estimate, not a live courier quote. Also available as
  `POST /api/shipping/estimate` (validated, rate-limited).

### Barcode / QR scan

- New **Scan barcode** (menu, and on Add parcel): scan the label
  barcode/QR, tracking ID fills in and the courier is auto-suggested.
- Native apps use the camera (expo-camera); the PWA uses the browser
  camera where supported, with scan-from-photo and paste fallbacks.
- Privacy: scanning happens on-device only; camera images are never
  uploaded or stored. Permission is asked only when you open Scan.

### Version

- App version 1.2.0 (Android versionCode 3, iOS build 3).

## v1.1.0 — 2026-12-25

### New order tracking page

- Rebuilt the parcel page with a clear status headline
  (e.g. “On its way · in Mumbai”, “Out for delivery today”),
  the latest courier scan underneath, and a progress bar with
  Ordered → Shipped → Out for delivery → Delivered stages.
- Origin → destination line with ETA and distance, plus
  “In transit n days · Updated x hr ago”.
- Tracking ID, carrier, origin, current city and destination
  shown as clean rows, with a share button.

### Movement map

- New map on the parcel page (OpenStreetMap — free, no API key)
  showing the origin, every scan city in order, the route line,
  the current city highlighted with a pulsing marker and
  “Now · city” label, and the destination with a dotted
  remaining route.
- Zoom +/−, fit-to-route reset, and drag to pan when zoomed in.
  Works the same on iOS, Android and the PWA, in your accent
  colour, with dark overlay in Dark/AMOLED themes.
- The map moves automatically as new courier scans arrive via
  hourly or manual refresh. Location is city-level from courier
  scans — not live GPS — and is labelled as such in the app.
- Privacy: map tile requests reveal only the city-level area
  being viewed, never your tracking ID, address or GPS.

### Scan timeline

- One vertical timeline (newest first) with each scan's status,
  location and date, replacing the separate Route / Live updates /
  Journey cards — less clutter, same information.

### Docs

- README simplified to features, downloads, install, tech stack,
  adding new features/contributing, and licence.
- Added a detailed iOS IPA install guide (AltStore/SideStore)
  in `docs/DOWNLOAD.md`.

### Version

- App version 1.1.0 (Android versionCode 2, iOS build 2).

## v1.0.0 — 2026-12-24

First public release (as Xkargo, formerly Trackly; now Dacovo).

- Live tracking for Indian couriers (Delhivery, Blue Dart, DTDC,
  Ekart, India Post, Amazon, Flipkart, Xpressbees, Shadowfax and
  more), with courier auto-suggested from the tracking ID.
- Gmail auto-import that asks before adding anything — no random
  orders, no flooding.
- Hourly courier checks with change-only notifications.
- Dacovo AI on-device delivery estimate and delay risk.
- Light / Dark / AMOLED black themes, 10 accent colours,
  Liquid Glass toggle.
- Private by design: per-user isolation, rate limiting, and
  export/delete your data anytime from Settings.
- Free on every platform: PWA, Android APK and iOS IPA, no app
  store needed.
