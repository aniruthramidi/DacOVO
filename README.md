<p align="center">
  <img src="https://trackly-pwa.vercel.app/icons/icon-512.png" alt="Dacovo logo" width="96" />
</p>

<h1 align="center">Dacovo</h1>

<p align="center">
  Every parcel, tracked. — iOS, Android and web.<br />
  Add a tracking ID, or let Dacovo find your orders from Gmail.
</p>

## Features

- 📦 **Live tracking** — Delhivery, Blue Dart, DTDC, Ekart, India Post, Amazon,
  Flipkart, Xpressbees, Shadowfax and more, with a clear status headline,
  progress bar, scan timeline, and a movement map on the parcel page
  (origin → each scan city → current city → destination, city-level,
  OpenStreetMap — no API key). The map moves as new courier scans arrive.
- 📧 **Gmail auto-import** — finds shipping emails and asks before adding
  anything. No random orders, no flooding.
- 🔔 **Hourly updates** — checks couriers every hour and notifies you only
  when something actually changes.
- 🧮 **Shipping estimator** — estimated courier prices (Cheapest/Fastest)
  before you send. Live Shiprocket rates when pincode→pincode and `SHIPROCKET_EMAIL`/`SHIPROCKET_PASSWORD` are set in backend env; otherwise a clearly labelled estimate.
- 📷 **Barcode / QR scan** — scan a label to add a parcel; on-device only.
- 💬 **Import anything** — paste WhatsApp/SMS text, screenshot OCR or
  web voice where the device/browser supports it; Dacovo extracts the
  tracking ID (animated) and asks before adding. Built-in **scam
  detector** for fake delivery messages.
- ⚡ **Android auto-import (opt-in)** — in the Android app, turn on
  Import → Auto-import and grant Notification access: Dacovo then
  checks SMS/WhatsApp delivery notifications on-device (courier,
  AWB/tracking ID, COD, delivery OTP), ignores personal/non-delivery
  messages, queues parcels for your approval (never adds silently)
  and saves delivery OTPs to the encrypted vault. Off by default;
  iOS/PWA use paste/share import (Apple/WhatsApp block message access).
- 🛠 **Tools** — share tracking link (anyone with the link sees status;
  OTP/COD/address are never included), family sharing, COD reminder,
  returns, delivery calendar + price watch, courier ratings, address
  book, OTP vault (secure storage native, AES-GCM encrypted on web),
  pincode serviceability (indicative unless live rates are configured),
  compare couriers, pickup **drafts** (booking not placed yet),
  Hindi/Telugu/Tamil for key screens, widget snapshot, Premium ₹99
  (trial UI only until store billing launches — nothing is charged).
- 👤 **Account or guest** — sign up/sign in or use everything as guest.
  Forgot password? Reset via an expiring single-use email link
  (backend needs a Resend or SMTP provider in env — see
  `backend/.env.example`; until then the app says so honestly).
- 👋 **Onboarding** — animated first-launch tour (welcome route,
  Gmail setup, theme/accent live preview, message auto-import /
  iPhone Shortcut guide); replay any time from Settings.
- 🤖 **Dacovo AI** — on-device delivery estimate and delay risk.
- 🎨 **Your look** — Light / Dark / AMOLED black, 10 accent colours,
  always-on Liquid Glass.
- 🧰 **More tools (v1.4.0)** — searchable Account hub + contextual
  parcel actions: Gmail periodic review queue, push registration,
  cloud sync, agent call/WhatsApp, drop points/lockers, proof of
  delivery, expense/warranty vault, delay/complaint/slot/insurance
  drafts, refunds, label QR, CSV, seller dashboard + hashed API keys,
  Live Activity/watch/shortcuts code, offline queue, referral,
  customs/carbon estimates, subscriptions, gift mode and team roles.
  Home stays clean; drafts/preferences never pretend a courier
  accepted them. See [v1.4.0 notes](docs/RELEASE_NOTES_v1.4.0.md).
- 🔒 **Private by design** — your parcels are yours alone; export or delete
  your data anytime from Settings.

## ⬇️ Download

**[⬇️ Download Dacovo — latest release](https://github.com/aniruthramidi/DacOVO/releases/latest)**

Current version: **v1.4.0** in PWA testing — see
[CHANGELOG.md](CHANGELOG.md) and
[release notes](docs/RELEASE_NOTES_v1.4.0.md).
The downloadable APK/IPA below are still the **v1.1.0** native builds
(file names predate the Dacovo name); fresh v1.4.0 APK/IPA builds are
pending device rebuild/testing, so use the PWA for the latest features.

| Platform | Link |
|---|---|
| 🌐 Web / PWA (any phone) | [**Open Dacovo**](https://trackly-pwa.vercel.app) |
| 🤖 Android | [**Dacovo.apk**](https://github.com/aniruthramidi/DacOVO/releases/download/v1.1.0/Xkargo.apk) |
| 🍎 iPhone / iPad | [**Dacovo.ipa**](https://github.com/aniruthramidi/DacOVO/releases/download/v1.1.0/Xkargo.ipa) |
| 🎬 iOS install tutorial | [**Watch the video**](https://github.com/aniruthramidi/DacOVO/releases/download/v1.1.0/xkargo-ipa-install-tutorial-screenrec.mp4) |

## Install

- **PWA (easiest):** open [trackly-pwa.vercel.app](https://trackly-pwa.vercel.app)
  → iPhone Safari: Share → **Add to Home Screen** · Android Chrome:
  **Install app**.
- **Android APK:** download `Dacovo.apk`, tap it, allow
  **Install unknown apps**, then Install.
- **iOS IPA:** the IPA is unsigned, so install it with AltStore/SideStore
  using your own Apple ID (refreshes every 7 days). Full step-by-step:
  [detailed IPA guide](docs/DOWNLOAD.md#-ios--install-the-ipa-detailed-guide)
  or watch the [tutorial video](https://github.com/aniruthramidi/DacOVO/releases/download/v1.1.0/xkargo-ipa-install-tutorial-screenrec.mp4).

More detail: [docs/DOWNLOAD.md](docs/DOWNLOAD.md) ·
Support: aniruthreddy1@gmail.com · [Telegram](https://t.me/+RLMlovFLmLswMDZl) · [Discord](https://discord.gg/AHTXnRV5Xb) ·
[Privacy](https://trackly-pwa.vercel.app/privacy.html) · [Terms](https://trackly-pwa.vercel.app/terms.html)

## Tech stack

- **App:** Expo / React Native + TypeScript (iOS, Android, web/PWA)
- **Backend:** FastAPI (Python), hosted on Vercel
- **Database:** Supabase Postgres

## Contribute

Contributors welcome — start here:

- 🟢 [Good first issues](docs/GOOD_FIRST_ISSUES.md) — 10 beginner tasks
- 📖 [Contributing guide](CONTRIBUTING.md) — setup, branches, checks, credit
- 🗺️ [Roadmap](docs/ROADMAP.md) — project structure and what's next
- 💬 [Discord](https://discord.gg/AHTXnRV5Xb) — questions and ideas
- 🐛 [Issues](https://github.com/aniruthramidi/DacOVO/issues) — bugs and features

Quick start:

```bash
git clone https://github.com/aniruthramidi/DacOVO.git
cd DacOVO
npm install --legacy-peer-deps
npx expo start -c        # scan the QR code with Expo Go
```

Checks before opening a PR:

```bash
npm test                 # unit tests for the pure src/lib helpers
npm run test:smoke       # broader frontend smoke suite
npm run typecheck        # tsc --noEmit
npm run lint
```

Ask before building a big feature. Keep changes small, no clutter.

## Licence

Proprietary — © 2026 Aniruth Reddy. All rights reserved.
See [LICENSE](LICENSE). No part of this software may be copied, modified or
distributed without prior written permission.
