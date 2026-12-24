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

For the phone to reach the backend, set `BACKEND_URL` in
`src/lib/parcels.ts` to your Mac's LAN IP, e.g. `http://192.168.1.5:8000`
(find it with `ipconfig getifaddr en0`).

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

## Honest limitations

- **Google verification:** `gmail.readonly` is a restricted scope. Testing
  with your own/test users works now; publishing to Play Store/App Store
  needs Google's security assessment (can take weeks, may cost money).
- **Courier live status:** no free universal tracking API. Each courier
  needs its own API access (Delhivery/Blue Dart etc. usually require a
  business account) or an aggregator like AfterShip/17TRACK (paid).
  MVP status comes from email + manual entry; timelines are illustrative.
- **Email parsing is pattern-based:** new sender formats can break it;
  add a sample email + test in `backend/tests/test_parser.py` per fix.
- Parcels are stored on-device (AsyncStorage) in the app and SQLite in the
  backend; user accounts + cloud sync (e.g. Supabase) are a later step.
- Push notifications on status change are not in the MVP yet.

## Next steps

1. Finish Gmail token exchange + sync in the backend.
2. Pick a tracking aggregator or first courier API for live status.
3. Accounts + Supabase sync, push notifications.
4. App icon, EAS builds for Play Store / App Store.
