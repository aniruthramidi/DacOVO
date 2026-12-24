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
Demo parcels (labelled DEMO) show immediately so you can test the UI.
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

For the phone to reach the backend, set **Settings → Backend URL** in the
app to your Mac's LAN IP, e.g. `http://192.168.1.5:8000`
(find it with `ipconfig getifaddr en0`). Default is `http://localhost:8000`
(simulator/web only). Also run uvicorn with `--host 0.0.0.0` so the phone
can connect: `uvicorn app.main:app --reload --host 0.0.0.0 --port 8000`.

## Live tracking with Ship24

Real courier status/events via [Ship24](https://docs.ship24.com/)
(hundreds of couriers incl. Indian ones). The API key stays on the
backend only — never in the app, never in chat/GitHub.

1. Sign up at https://www.ship24.com → subscribe to the **free plan**
   (docs: "free plan available" for integration/testing).
2. Get your key: https://dashboard.ship24.com/integrations/api-keys
   (a Default key is created after subscribing).
3. On your Mac: `cp backend/.env.example backend/.env`, then edit
   `backend/.env` and set `SHIP24_API_KEY=<your key>`.
4. Restart backend (with `--host 0.0.0.0`), in the app set
   **Settings → Backend URL** to `http://<Mac LAN IP>:8000`.
5. Settings → Ship24 should say "Connected". Add a parcel (live status
   fetched automatically) or open a parcel → **Refresh live status**.
   Test without a real parcel using Ship24 sample numbers, e.g.
   `SHIP24_SAMPLE_OUT_FOR_DELIVERY_000` / `SHIP24_SAMPLE_DELIVERED_000`.

Backend endpoints: `GET /api/ship24/status`,
`POST /api/ship24/track {trackingNumber, courier?}`,
`GET /api/ship24/track/{trackingNumber}`, `GET /api/ship24/couriers`.
Without a key they return 503 with setup instructions and the app shows
an honest banner; manual tracking keeps working.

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

## API

- `GET /api/health`
- `POST /api/parse-email` `{subject, body, sender}` → tracking info
- `GET/POST /api/parcels`, `PATCH/DELETE /api/parcels/{id}` (SQLite)
- `GET /api/gmail/auth/start`, `GET /api/gmail/auth/callback`, `POST /api/gmail/sync` (stubs)
- `GET /api/ship24/status`, `POST /api/ship24/track`, `GET /api/ship24/track/{trackingNumber}`, `GET /api/ship24/couriers`

## Honest limitations

- **Google verification:** `gmail.readonly` is a restricted scope. Testing
  with your own/test users works now; publishing to Play Store/App Store
  needs Google's security assessment (can take weeks, may cost money).
- **Courier live status:** via Ship24 (free plan for testing; paid plans
  per shipment after that). Needs the backend running with
  `SHIP24_API_KEY` in `backend/.env`; without it, status comes from
  email + manual entry and timelines are illustrative.
- **Email parsing is pattern-based:** new sender formats can break it;
  add a sample email + test in `backend/tests/test_parser.py` per fix.
- Parcels are stored on-device (AsyncStorage) in the app and SQLite in the
  backend; user accounts + cloud sync (e.g. Supabase) are a later step.
- Push notifications on status change are not in the MVP yet.

## Next steps

1. Finish Gmail token exchange + sync in the backend.
2. Ship24 live tracking is in — get the free key and test with a real parcel.
3. Accounts + Supabase sync, push notifications.
4. App icon, EAS builds for Play Store / App Store.
