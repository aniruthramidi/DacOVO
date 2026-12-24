# Trackly

Track parcels on iOS + Android, auto-added from Gmail shipping emails.
Expo React Native app + FastAPI backend. India couriers first: Delhivery,
Blue Dart, DTDC, Ekart, India Post, Amazon, Flipkart, Xpressbees, Shadowfax.

## Run the app (Mac)

```bash
cd trackly
npm install
npx expo start
```

Scan the QR with Expo Go (iPhone Camera / Android Expo Go app), same Wi-Fi.
The app starts empty — no sample parcels. (Any demo parcels saved by an
older build are removed automatically on load; your own parcels are kept.)
Add a parcel manually, tap it for the timeline, filter by status.

## Map + cities

- Home shows a map preview of your most urgent parcel; parcel detail shows
  the full route map with tappable markers (origin → current → destination),
  dashed route line, distance and ETA estimate.
- 40 major Indian cities built in with coordinates (`src/lib/cities.ts`),
  searchable in the Add screen (origin / destination / current city).
  Backend mirrors it: `GET /api/cities?q=beng` → matches with lat/lng, and
  the email parser extracts origin/destination/current city from shipping
  emails when mentioned.
- Map uses `react-native-maps`, which is included in Expo Go on iOS/Android
  (Apple Maps on iOS, Google Maps on Android — no API key needed in Expo Go).
  A production Android build will need a Google Maps API key in app.json.

## Menu, Gmail linking & dark mode

- Tap the ☰ hamburger (top-left on Home) for the slide-in menu: Home,
  Add parcel, **Connect Gmail** (account linking lives here now, not on
  Home), Settings, and About/version.
- **Settings → Appearance:** Light / Dark / System. Default is Dark
  (Trackly's original look); the choice is saved on-device
  (AsyncStorage) and applies to every screen, including the drawer
  and map fallback card. System follows the phone's appearance.

## Run the backend (Mac, second terminal)

```bash
cd trackly/backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

Check: open http://localhost:8000/api/health → `{"ok": true, ...}`
Tests: `python -m pytest -q`

Default Backend URL is the live backend
`https://trackly-beta-three.vercel.app` — no setup needed. For local
dev, set **Settings → Backend URL** to your Mac's LAN IP, e.g.
`http://192.168.1.5:8000` (find it with `ipconfig getifaddr en0`), and
run uvicorn with `--host 0.0.0.0` so the phone
can connect: `uvicorn app.main:app --reload --host 0.0.0.0 --port 8000`.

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

Setup: `cp backend/.env.example backend/.env`, fill any keys you have
(none needed for ShipTrack), restart backend with `--host 0.0.0.0`,
in the app set **Settings → Backend URL** to
`http://<Mac LAN IP>:8000`. Settings → Live tracking providers shows
each provider connected/off + its free limit. Add a parcel (live
status fetched automatically) or open a parcel → **Refresh live
status**; the result says which provider answered.

Backend endpoints: `GET /api/tracking/status`,
`POST /api/tracking/track {trackingNumber, courier?, provider?}`,
`GET /api/tracking/track/{trackingNumber}?courier=Delhivery`.
Legacy Ship24-only routes still work: `GET /api/ship24/status`,
`POST /api/ship24/track`, `GET /api/ship24/track/{trackingNumber}`,
`GET /api/ship24/couriers`. With no provider able to answer, the app
shows an honest banner; manual tracking keeps working.

## Connect Gmail (auto-add) — Google Cloud setup

1. Go to https://console.cloud.google.com → create a project "Trackly".
2. APIs & Services → Library → enable **Gmail API**.
3. OAuth consent screen → External → add your own email as a **test user**
   (works immediately for testing; public launch needs Google verification).
4. Credentials → Create OAuth client ID → **Web application**.
   Authorized redirect URI: `http://localhost:8000/api/gmail/auth/callback`
5. Copy `backend/.env.example` to `backend/.env`, paste client ID + secret
   there only. **Never put secrets in the app or commit `.env`.**
6. Restart backend, open the app → ☰ menu → Connect Gmail.

Current state: auth start returns the real Google consent URL; callback token
exchange and inbox sync are stubs (`/api/gmail/auth/callback`, `/api/gmail/sync`)
— next step is exchanging the code, storing the refresh token server-side,
listing messages matching shipping senders, and running each through
`backend/app/parser.py` (already tested against sample Amazon / Flipkart /
Myntra / Meesho / Delhivery / Blue Dart / DTDC / Ekart emails).

## Host backend FREE on Vercel (no billing/card)

Same setup as Tunely's live backend. Vercel Hobby is free, no card.
`backend/api/index.py` + `backend/vercel.json` (no rewrites — Vercel's
native FastAPI routing) are ready; SQLite goes to `/tmp` (ephemeral,
resets on cold start until a real DB is added).

1. https://vercel.com → sign in with GitHub → **Add New → Project** →
   import **aniruthramidi/Trackly**.
2. **Root Directory: `backend`** (important). Framework preset:
   leave auto-detected / Other. No build command needed.
3. Environment Variables (add before first deploy):
   - `GOOGLE_CLIENT_ID` = your Trackly OAuth client ID
   - `GOOGLE_CLIENT_SECRET` = your client secret (only here + local
     `.env`, never in git/chat/app)
   - Optional: `TRACE_API_KEY`, `SHIP24_API_KEY`, `LASTSCANNED_API_KEY`
     (ShipTrack needs no key)
4. **Deploy.** Live URL: `https://trackly-beta-three.vercel.app`.
   Check `https://trackly-beta-three.vercel.app/api/health` → `{"ok": true, ...}`
   (root `/` also returns service info).
5. Google Cloud Console → Credentials → Trackly Backend OAuth client →
   add Authorized redirect URI:
   `https://<your-url>/api/gmail/auth/callback`
6. Vercel → Project → Settings → Environment Variables → add
   `GOOGLE_REDIRECT_URI=https://<your-url>/api/gmail/auth/callback`
   → Deployments → **Redeploy** (env changes need a redeploy).
7. In the app the default Backend URL is already
   `https://trackly-beta-three.vercel.app` (old localhost default
   auto-migrates).

Every push to GitHub `main` auto-redeploys after that.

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
2. Google Cloud Console → Credentials → Trackly Backend OAuth client →
   add Authorized redirect URI:
   `https://<cloud-run-url>/api/gmail/auth/callback`
3. Set the same on the service and redeploy env only:

   ```bash
   gcloud run services update trackly-backend --region asia-south1 \
     --project trackly-518713 \
     --update-env-vars GOOGLE_REDIRECT_URI=https://<cloud-run-url>/api/gmail/auth/callback
   ```

4. In the app: **Settings → Backend URL** =
   `https://<cloud-run-url>` (no trailing slash needed).

## API

- `GET /api/health`
- `POST /api/parse-email` `{subject, body, sender}` → tracking info
- `GET/POST /api/parcels`, `PATCH/DELETE /api/parcels/{id}` (SQLite)
- `GET /api/gmail/auth/start`, `GET /api/gmail/auth/callback`, `POST /api/gmail/sync` (stubs)
- `GET /api/tracking/status`, `POST /api/tracking/track`, `GET /api/tracking/track/{n}` (ShipTrack→Trace→Ship24→LastScanned)
- `GET /api/ship24/status`, `POST /api/ship24/track`, `GET /api/ship24/track/{trackingNumber}`, `GET /api/ship24/couriers` (legacy)

## Honest limitations

- **Google verification:** `gmail.readonly` is a restricted scope. Testing
  with your own/test users works now; publishing to Play Store/App Store
  needs Google's security assessment (can take weeks, may cost money).
- **Courier live status:** ShipTrack (free/no-key, Indian couriers)
  first, then Trace / Ship24 / LastScanned free tiers (keys in
  `backend/.env`). Needs the backend running; free allowances are
  small (see table above), and ShipTrack only answers when the
  selected courier matches. Without any provider, status comes from
  email + manual entry and timelines are illustrative.
- **Email parsing is pattern-based:** new sender formats can break it;
  add a sample email + test in `backend/tests/test_parser.py` per fix.
- Parcels are stored on-device (AsyncStorage) in the app and SQLite in the
  backend; user accounts + cloud sync (e.g. Supabase) are a later step.
- Push notifications on status change are not in the MVP yet.

## Next steps

1. Finish Gmail token exchange + sync in the backend.
2. Live tracking is in (ShipTrack no-key + 3 free key providers) — test with a real parcel; add free keys for more coverage.
3. Accounts + Supabase sync, push notifications.
4. App icon, EAS builds for Play Store / App Store.
