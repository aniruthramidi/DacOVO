# Xkargo

Track parcels on iOS + Android, orders reviewed from Gmail shipping emails before adding.
Expo React Native app + FastAPI backend. India couriers first: Delhivery,
Blue Dart, DTDC, Ekart, India Post, Amazon, Flipkart, Xpressbees, Shadowfax.

> Xkargo was formerly named Trackly. The GitHub repo, PWA/backend URLs,
> package/bundle ID and on-device storage keys still say `trackly` —
> same app, so updates install over the old one and data is kept.

## ⬇️ Download Xkargo

[![PWA](https://img.shields.io/badge/PWA-Live_now-00E5FF?style=for-the-badge&logo=googlechrome&logoColor=black)](https://trackly-pwa.vercel.app)
[![iOS IPA](https://img.shields.io/badge/iOS-IPA_12.3_MB-000000?style=for-the-badge&logo=apple&logoColor=white)](docs/DOWNLOAD.md#-ios--install-the-ipa-detailed-guide)
[![Android APK](https://img.shields.io/badge/Android-APK_88_MB-3DDC84?style=for-the-badge&logo=android&logoColor=black)](docs/DOWNLOAD.md#-android--direct-apk-install)
[![Discord](https://img.shields.io/badge/Discord-Join_support-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/AHTXnRV5Xb)

| Platform | Download | Size |
|---|---|---|
| 🌐 iPhone / Android / Desktop | [**Open the PWA →**](https://trackly-pwa.vercel.app) — iPhone: Safari → Share → **Add to Home Screen** · Android: Chrome → **Install app** | — |
| 🍎 iPhone / iPad | [**`Xkargo.ipa` ⬇️**](https://github.com/aniruthramidi/Trackly/releases/download/v1.0.0/Xkargo.ipa) → [detailed IPA install guide](docs/DOWNLOAD.md#-ios--install-the-ipa-detailed-guide) (AltStore/SideStore, Developer Mode, trust, 7-day refresh) | 12.3 MB |
| 🤖 Android | [**`Xkargo.apk` ⬇️**](https://github.com/aniruthramidi/Trackly/releases/download/v1.0.0/Xkargo.apk) → tap it, allow **Install unknown apps**, Install | 88 MB |

Full guide: [docs/DOWNLOAD.md](docs/DOWNLOAD.md) ·
Privacy: https://trackly-pwa.vercel.app/privacy.html ·
Support: [Discord](https://discord.gg/AHTXnRV5Xb)

© 2026 Aniruth Reddy. All rights reserved.

## Run the app (Mac)

```bash
cd Trackly
npm install
npx expo start
```

Scan the QR with Expo Go (iPhone Camera / Android Expo Go app), same Wi-Fi.

Native projects live in distinct folders: `ios/` (Xcode) and `android/`
(Android Studio). On a fresh clone run
`npx expo prebuild --platform all --no-install` once to regenerate the
binary icons/splash/gradle wrapper, then see [docs/NATIVE.md](docs/NATIVE.md).
The app starts empty — no sample parcels. (Any demo parcels saved by an
older build are removed automatically on load; your own parcels are kept.)
Add a parcel manually, tap it for the timeline, filter by status.

## Order details (recognise what is arriving)

Gmail sync + the email parser extract, where the email mentions them:
product/item name, store/marketplace, order ID, seller, quantity,
order amount, COD amount to pay, expected delivery date, email
subject/date, and a product image (safe `https://` images from the
email HTML only; logos/tracking pixels ignored). Home cards lead with
the product name + image and a store · order # · arriving line; parcel
detail has an **Order details** section with every field. Duplicate
emails for one parcel merge (newest status wins, older order
confirmation fills gaps), and re-syncing updates existing parcels
instead of duplicating them. Manual Add stays minimal — tracking ID +
shipping-partner dropdown only; order details fill in automatically.
The partner is suggested from the tracking ID format (FMPC/FMPP → Ekart,
TBA → Amazon, EE…IN → India Post, SF → Shadowfax, long numeric →
Delhivery/Xpressbees, etc.): strong matches are pre-selected, the sheet
shows a Recommended section with reasons plus a search bar, and a manual
pick is never overridden.
ETA is shown in one standard format everywhere (Home, detail, Gmail
review): "Arriving today / tomorrow / in n days" from the courier or
expected date, otherwise a status range (ordered 4-6 days, shipped
3-5 days, out for delivery today). The exact expected date is only in
Order details.

## Route + cities

- No map: the parcel page shows the route as a text journey — where the
  shipment was created / first scanned, through every scan city as the
  product moves, to the current city — plus origin / current /
  destination cities and the status timeline.
- Origin, current and delivery cities are fetched from the shipping
  partner when a parcel is added, opened, refreshed on Home, or imported
  from Gmail — users never enter cities. Email-derived cities are only a
  fallback until courier data arrives; courier data overrides them. If
  the courier has not shared a destination yet, the app shows
  "Destination: updating from courier".
- 40 major Indian cities built in (`src/lib/cities.ts`) for route
  distance/ETA estimates.
- **Mark as delivered** (parcel page, or long-press / ⋯ on a Home card)
  sticks even if the courier/Gmail still says in transit; undo is in the
  same place. **Delete order** asks first, then removes the parcel and
  blocks its tracking ID from Gmail re-import.

## Menu, Gmail linking & dark mode

- Tap the ☰ hamburger (top-left on Home) for the slide-in menu: Home,
  Add parcel, **Connect Gmail** (account linking lives here now, not on
  Home), Settings, and About/version.
- **Settings → Appearance:** Light / Dark / AMOLED Black (pure `#000`
  background) / System, plus **Accent colour**: Cyan (default), Violet,
  Green, Orange, Pink, Blue, Red, Gold, Teal or White (monochrome —
  white on dark/AMOLED, black on light). Black/white/grey base with the chosen accent
  everywhere (buttons, highlights, status colours, AMOLED included).
  Default is Dark + Cyan; both choices are saved on-device (AsyncStorage)
  and apply to every screen, including the drawer. System follows the
  phone's appearance.

## Run the backend (Mac, second terminal)

```bash
cd Trackly/backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

Tests: `python -m pytest -q`

You normally do not need to run this: the service is integrated into
the app (no user-facing backend settings or integration pages).

## Live tracking (4 free providers, fallback chain)

Real courier status/events through your backend, tried in order —
first success wins (change order with `TRACKING_PROVIDERS` in
`backend/.env`). Keys stay on the backend only — never in the app,
never in chat/GitHub.

| Provider | Free allowance | Key |
|---|---|---|
| **ShipTrack** | Free, no key (Indian couriers) | none |
| **Trace API** | 200 lookups/month | `TRACE_API_KEY` |
| **Ship24** | 10 shipments/month or 100 calls/month (by plan) | `SHIP24_API_KEY` |
| **LastScanned** | 3 tracking numbers/day | `LASTSCANNED_API_KEY` |

1. **ShipTrack (works immediately, no signup):** public API of
   [Aswincloud/shiptrack](https://github.com/Aswincloud/shiptrack)
   (MIT — thanks!). Covers Blue Dart, Delhivery, DTDC, Ekart,
   India Post, Amazon Shipping, Shiprocket, ST Courier, Professional
   Couriers, Franch Express, AKR, Shree Maruti. Just pick the right
   courier when adding the parcel. Optional `SHIPTRACK_BASE_URL` to
   self-host, `SHIPTRACK_ENABLED=false` to disable.
2. **Trace API:** sign up at https://traceapi.dev/signup, copy the
   `trc_live_...` key from the dashboard API keys page →
   `TRACE_API_KEY=` in `backend/.env`.
3. **Ship24:** sign up at https://www.ship24.com (free plan), key at
   https://dashboard.ship24.com/integrations/api-keys →
   `SHIP24_API_KEY=`. Test numbers: `SHIP24_SAMPLE_OUT_FOR_DELIVERY_000`.
4. **LastScanned:** free account at
   https://app.lastscanned.com/login?via=api, key (`lsk_live_...`)
   in the dashboard → `LASTSCANNED_API_KEY=`.

Setup (owner only): add any keys you have (none needed for ShipTrack)
in Vercel → Project → Settings → Environment Variables, then redeploy.
Provider/backend integration details are intentionally not shown in
the app. Add a parcel or open one — live status and courier cities
refresh automatically.

Backend endpoints: `POST /api/tracking/track {trackingNumber, courier?}`,
`GET /api/tracking/track/{trackingNumber}?courier=Delhivery`.
Provider names/keys/status are never exposed publicly, and there are
no legacy provider routes to bypass the cache/quota guard. With no
provider able to answer, the app shows an honest banner; manual
tracking keeps working.

## Connect Gmail (review before adding) — Google Cloud setup

1. Go to https://console.cloud.google.com → create a project "Xkargo".
2. APIs & Services → Library → enable **Gmail API**.
3. OAuth consent screen → External → add your own email as a **test user**
   (works immediately for testing; public launch needs Google verification).
4. Credentials → Create OAuth client ID → **Web application**.
   Authorized redirect URI: `https://trackly-beta-three.vercel.app/api/gmail/auth/callback`
5. Put client ID + secret in Vercel env vars only.
   **Never put secrets in the app or commit them.**
6. Redeploy, open the app → ☰ menu → Connect Gmail.

Current state: **fully implemented.** Connect Gmail opens Google consent
(read-only); the callback exchanges the code for tokens, stores them
server-side only (secure HttpOnly cookie + database session store —
Postgres when `DATABASE_URL` is set, else ephemeral SQLite in `/tmp`
where a cold start may ask you to reconnect), and shows a cyan/black
"Gmail connected" page. Back in the app, **Sync now** searches the last
45 days of shipping emails, parses each with `backend/app/parser.py`,
and smart-imports only clear shipments (recent tracking ID + known
courier/store + shipping intent; promos, invoices, OTPs, returns,
order confirmations and deliveries older than 7 days are skipped and
counted, confirmations only enrich their shipped parcel). **Sync never
adds anything by itself:** it shows a review list (new orders, updates to
tracked orders, already added) with checkboxes — high-confidence active
orders and updates are pre-ticked, delivered/low-confidence are not — and
only **Add selected (n)** saves. **Skip these** blocks unticked orders so
they are never asked about again; Cancel leaves them for next sync. An
unfinished review is restored next time the Gmail screen opens. Parcels are
deduped by tracking/order ID, active first, delivered last. **Disconnect Gmail**
deletes the session and revokes the token at Google. If
`GOOGLE_CLIENT_SECRET` is missing from Vercel env vars, the app and the
callback page say exactly that — add it in Vercel → Settings →
Environment Variables and redeploy (never paste it in chat/app/git).

## Host backend FREE on Vercel (no billing/card)

Same setup as Tunely's live backend. Vercel Hobby is free, no card.
`backend/api/index.py` + `backend/vercel.json` (no rewrites — Vercel's
native FastAPI routing) are ready. Storage: Postgres when
`DATABASE_URL` is set (persistent, see below), else SQLite in `/tmp`
(ephemeral, resets on cold start).

1. https://vercel.com → sign in with GitHub → **Add New → Project** →
   import **aniruthramidi/Trackly**.
2. **Root Directory: `backend`** (important). Framework preset:
   leave auto-detected / Other. No build command needed.
3. Environment Variables (add before first deploy):
   - `GOOGLE_CLIENT_ID` = your Xkargo OAuth client ID
   - `GOOGLE_CLIENT_SECRET` = your client secret (only here,
     never in git/chat/app)
   - Optional: `TRACE_API_KEY`, `SHIP24_API_KEY`, `LASTSCANNED_API_KEY`
     (ShipTrack needs no key)
   - Recommended: `DATABASE_URL` + `TOKEN_ENCRYPTION_KEY` (next section)
4. **Deploy.** Live URL: `https://trackly-beta-three.vercel.app`.
   Check `https://trackly-beta-three.vercel.app/api/health` → `{"ok": true, ...}`
   (root `/` returns only a minimal ok/copyright response; API docs
   pages are disabled and responses send `X-Robots-Tag: noindex`).
5. Google Cloud Console → Credentials → Xkargo Backend OAuth client →
   add Authorized redirect URI:
   `https://<your-url>/api/gmail/auth/callback`
6. Vercel → Project → Settings → Environment Variables → add
   `GOOGLE_REDIRECT_URI=https://<your-url>/api/gmail/auth/callback`
   → Deployments → **Redeploy** (env changes need a redeploy).
7. The app is already integrated with the live service; there is no
   backend setting for users to change.

Every push to GitHub `main` auto-redeploys after that.

## Persistent database FREE with Supabase (do this before public launch)

Without this, Gmail sessions + backend parcels live in ephemeral
SQLite (`/tmp` on Vercel) and reset on cold starts. With it, they are
in Postgres and survive. Tables are created automatically; session
ids are stored hashed and Gmail tokens encrypted at rest when
`TOKEN_ENCRYPTION_KEY` is set. **Never paste either value in chat,
git, or the app — Vercel env vars only.**

1. https://supabase.com → sign in (GitHub) → **New project** (free
   tier, no card). Pick a strong database password and save it in
   your password manager; region: closest to India (e.g. Mumbai /
   Singapore).
2. Wait for the project to finish provisioning, then click
   **Connect** (top of the project dashboard) → **Transaction
   pooler** → copy the URI. It looks like
   `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres`
   — port **6543** (transaction pooler) is the right one for
   serverless; do not use the direct 5432 connection on Vercel.
   Replace `<password>` with your database password.
   (Neon free tier also works: create project → copy its pooled
   connection string.)
3. Generate the token-encryption key on your Mac:
   `python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`
   (needs `pip install cryptography`, or use the backend venv.)
4. Vercel → Xkargo project → Settings → Environment Variables →
   add `DATABASE_URL` = the pooler URI and `TOKEN_ENCRYPTION_KEY` =
   the generated key (Production). **Required in production:** without
   the key, Gmail tokens would be stored unencrypted in Postgres.
   Keep a backup of the key — losing it forces every user to
   reconnect Gmail.
5. Deployments → **Redeploy** (env changes need a redeploy).
6. Verify: open `https://trackly-beta-three.vercel.app/api/health` →
   `"persistent":true,"gmailConfigured":true` (health is intentionally
   minimal — booleans only). Note: with `DATABASE_URL` set but no
   `TOKEN_ENCRYPTION_KEY`, Gmail stays **off** by design.
   Then Connect Gmail in the app once more (old `/tmp` sessions do
   not carry over to Postgres) — after that, cold starts no longer
   log anyone out.

## Optional later: Google Cloud Run (needs billing)

`backend/Dockerfile` is also ready (python slim, uvicorn on `$PORT`, default
8080; SQLite in `/tmp` — writable but ephemeral, resets on cold start).
Only use this if you later add a billing account; Vercel above is free.

**Billing account required:** Cloud Run needs a billing account linked to
the project (free tier covers light use, but a card must be on file):
console.cloud.google.com → Billing → link account to project
`trackly-518713`.

Install gcloud CLI (https://cloud.google.com/sdk/docs/install), then from
the repo root:

```bash
gcloud auth login
gcloud config set project trackly-518713
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com
```

Store the Google client secret in Secret Manager (recommended — never in
git/chat), then deploy:

```bash
printf '%s' 'PASTE_CLIENT_SECRET_HERE' | \
  gcloud secrets create google-client-secret --data-file=-

gcloud run deploy trackly-backend --source backend \
  --region asia-south1 --allow-unauthenticated \
  --project trackly-518713 \
  --set-env-vars GOOGLE_CLIENT_ID=YOUR_CLIENT_ID \
  --set-secrets GOOGLE_CLIENT_SECRET=google-client-secret:latest
```

Quick alternative without Secret Manager (secret visible in service
config — testing only): replace `--set-secrets ...` with
`--set-env-vars GOOGLE_CLIENT_ID=...,GOOGLE_CLIENT_SECRET=...`.
Optional tracking keys the same way: `TRACE_API_KEY`, `SHIP24_API_KEY`,
`LASTSCANNED_API_KEY` (ShipTrack needs no key).

Deploy prints the service URL, e.g.
`https://trackly-backend-xxxx-el.a.run.app`. Then:

1. Check: open `https://<cloud-run-url>/api/health` → `{"ok": true, ...}`
2. Google Cloud Console → Credentials → Xkargo Backend OAuth client →
   add Authorized redirect URI:
   `https://<cloud-run-url>/api/gmail/auth/callback`
3. Set the same on the service and redeploy env only:

   ```bash
   gcloud run services update trackly-backend --region asia-south1 \
     --project trackly-518713 \
     --update-env-vars GOOGLE_REDIRECT_URI=https://<cloud-run-url>/api/gmail/auth/callback
   ```

4. Point the build-time `EXPO_PUBLIC_TRACKLY_BACKEND_URL` override at
   `https://<cloud-run-url>` if you ever switch hosts (internal only).

## API

- `GET /api/health` (minimal booleans only)
- `POST /api/parse-email` (connected Gmail session required)
- `GET/POST /api/parcels`, `PATCH/DELETE /api/parcels/{id}`
  (session-scoped to the owner; never a public list; create is
  idempotent per owner + tracking ID)
- `GET /api/gmail/auth/start`, `GET /api/gmail/auth/callback` (HTML page),
  `GET /api/gmail/status`, `POST /api/gmail/sync`, `POST /api/gmail/logout`
  (session via secure HttpOnly cookie or `X-Trackly-Session` header)
- `GET /api/privacy/export`, `POST /api/privacy/delete`
  (session-authenticated; delete revokes Google access)
- `POST /api/tracking/track`, `GET /api/tracking/track/{n}`
  (cached 12 min, concurrent lookups deduped, provider quota guard;
  responses carry a change-detection `fingerprint`)
- `POST /api/tracking/refresh-batch` (session-scoped, 10/hour: app
  sends last-seen fingerprints, only changed parcels return in full)

## Security & abuse controls

- Sliding-window rate limits per IP + session + endpoint (DB-backed
  with Postgres): Gmail sync 3/10 min + 10/hour, auth start 5/10 min,
  tracking 30/min + 10/min per parcel, privacy export/delete 3/hour;
  `429` with `Retry-After`, and the app backs off instead of retrying.
- Request-size caps, tracking-ID/courier validation, scanner-path
  blocking (`.env`, `wp-admin`, … → 404), method allowlist, locked
  CORS (native app needs none; `CORS_ORIGINS` for web), HSTS/CSP/
  nosniff/frame/referrer/permissions headers, generic errors (no
  provider names, raw errors, or stack traces), docs/OpenAPI off.
- Audit log stores hashed IP + route template + status only (30 days);
  no bodies, tracking IDs, or email content. Secrets only in Vercel
  env vars; `npm run check:secrets` scans tracked files.

## Xkargo AI (on-device)

Delivery-window estimate + delay risk in parcel detail and home ETA,
computed locally — no external AI API, nothing leaves the phone. It
blends courier priors, route distance, status, scan gaps, weekday
effects, and aggregates learned on-device from your delivered parcels
(per-courier count/average days only; delete-my-data clears them).
Always labelled an estimate, not a guarantee.

## User isolation

Every account endpoint is bound to the owning session: parcels carry
an owner hash, parcel ids are unguessable, and another user changing
session/parcel/tracking ids gets generic 401/404 — covered by IDOR
tests (`backend/tests/test_isolation.py`), including tampered,
expired and revoked sessions. On Gmail login the session id rotates;
the app claims the new id once with a device secret only it knows
(server stores hashes only, constant-time compare).

## Free distribution (GitHub APK + PWA + free stores)

No Play Store ($25) or App Store ($99/yr) fees. Android: signed APK
(EAS `preview` profile) published on GitHub Releases and reused for
Amazon Appstore, Samsung Galaxy Store and itch.io. iPhone/browser:
installable PWA (`npm run export:web` → `dist/`, deployed as its own
Vercel project; set `CORS_ORIGINS` to the PWA origin on the backend
project). F-Droid/IzzyOnDroid metadata is drafted in
`docs/FDROID_METADATA_DRAFT.yml` but blocked until an open-source
licence is chosen (current licence is proprietary). Full steps,
listing packs and update/signing rules: `docs/FREE_RELEASE.md`.

## Honest limitations

- **Google verification:** `gmail.readonly` is a restricted scope. Testing
  with your own/test users works now; public Gmail use on any route
  (free stores included) needs Google's security assessment (can
  take weeks, may cost money).
- **Courier live status:** ShipTrack (free/no-key, Indian couriers)
  first, then Trace / Ship24 / LastScanned free tiers (keys in
  `backend/.env`). Needs the backend running; free allowances are
  small (see table above), and ShipTrack only answers when the
  selected courier matches. Without any provider, status comes from
  email + manual entry and timelines are illustrative.
- **Email parsing is pattern-based:** new sender formats can break it;
  add a sample email + test in `backend/tests/test_parser.py` per fix.
- Parcels are stored on-device (AsyncStorage) in the app; backend
  parcels + Gmail sessions are in Postgres when `DATABASE_URL` is set
  (Supabase free tier, see above), else ephemeral SQLite. User
  accounts + cross-device cloud sync are a later step.
- **Hourly refresh + notifications:** active parcels are checked about
  every hour (foreground timer + OS background task, Settings →
  Updates & notifications). A parcel only updates — and you are only
  notified — when status, a scan, the city, or the ETA actually
  changed; unchanged parcels are untouched. Notifications are local
  (no push server/token), private by default (item + status + city,
  never tracking ID/amount/address), with hide-details and quiet-hours
  options; tapping opens the parcel. Expo Go limits background tasks
  and Android notifications — a development/production build gets the
  full hourly behaviour, and the OS decides exact background timing.

## Next steps

1. Gmail review-before-adding is in — connect + Sync now, tick orders, Add selected.
2. Live tracking is in (ShipTrack no-key + 3 free key providers) — test with a real parcel; add free keys for more coverage.
3. Set `DATABASE_URL` + `TOKEN_ENCRYPTION_KEY` in Vercel (Supabase
   free, steps above), then accounts + cloud sync.
4. Free release route chosen (no Play/App Store fees): Android APK
   via GitHub Releases + Amazon Appstore + Samsung Galaxy Store +
   itch.io, installable PWA for iPhone/browsers, F-Droid metadata
   drafted but blocked until an open-source licence is chosen.
   Exact steps: `docs/FREE_RELEASE.md`; checklist:
   `docs/RELEASE_CHECKLIST.md`.

---

© 2026 Aniruth Reddy. All rights reserved.
