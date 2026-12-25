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
- 💬 **Import anything** — paste WhatsApp/SMS, screenshot, or voice;
  Dacovo extracts the tracking ID (animated) and asks before adding.
  Built-in **scam detector** for fake delivery messages.
- 🛠 **Tools** — share tracking link, family sharing, COD reminder,
  returns, delivery calendar + price watch, courier ratings, address
  book, OTP vault, pincode serviceability, compare couriers, pickup
  drafts, Hindi/Telugu/Tamil, widget snapshot, Premium ₹99.
- 👤 **Account or guest** — sign up/sign in, or use everything as guest.
- 🤖 **Dacovo AI** — on-device delivery estimate and delay risk.
- 🎨 **Your look** — Light / Dark / AMOLED black, 10 accent colours,
  Liquid Glass toggle.
- 🔒 **Private by design** — your parcels are yours alone; export or delete
  your data anytime from Settings.

## ⬇️ Download

**[⬇️ Download Dacovo — latest release](https://github.com/aniruthramidi/XkargO/releases/latest)**

Current version: **v1.2.0** (in PWA testing; release planned 2026-12-26) —
see [CHANGELOG.md](CHANGELOG.md) and
[release notes](docs/RELEASE_NOTES_v1.2.0.md).

| Platform | Link |
|---|---|
| 🌐 Web / PWA (any phone) | [**Open Dacovo**](https://trackly-pwa.vercel.app) |
| 🤖 Android | [**Dacovo.apk**](https://github.com/aniruthramidi/XkargO/releases/download/v1.1.0/Xkargo.apk) |
| 🍎 iPhone / iPad | [**Dacovo.ipa**](https://github.com/aniruthramidi/XkargO/releases/download/v1.1.0/Xkargo.ipa) |
| 🎬 iOS install tutorial | [**Watch the video**](https://github.com/aniruthramidi/XkargO/releases/download/v1.1.0/xkargo-ipa-install-tutorial-screenrec.mp4) |

## Install

- **PWA (easiest):** open [trackly-pwa.vercel.app](https://trackly-pwa.vercel.app)
  → iPhone Safari: Share → **Add to Home Screen** · Android Chrome:
  **Install app**.
- **Android APK:** download `Dacovo.apk`, tap it, allow
  **Install unknown apps**, then Install.
- **iOS IPA:** the IPA is unsigned, so install it with AltStore/SideStore
  using your own Apple ID (refreshes every 7 days). Full step-by-step:
  [detailed IPA guide](docs/DOWNLOAD.md#-ios--install-the-ipa-detailed-guide)
  or watch the [tutorial video](https://github.com/aniruthramidi/XkargO/releases/download/v1.1.0/xkargo-ipa-install-tutorial-screenrec.mp4).

More detail: [docs/DOWNLOAD.md](docs/DOWNLOAD.md) ·
Support: [Discord](https://discord.gg/AHTXnRV5Xb) ·
[Privacy](https://trackly-pwa.vercel.app/privacy.html)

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
- 🐛 [Issues](https://github.com/aniruthramidi/XkargO/issues) — bugs and features

Quick start:

```bash
git clone https://github.com/aniruthramidi/XkargO.git
cd XkargO
npm install --legacy-peer-deps
npx expo start -c        # scan the QR code with Expo Go
```

Ask before building a big feature. Keep changes small, no clutter.

## Licence

Proprietary — © 2026 Aniruth Reddy. All rights reserved.
See [LICENSE](LICENSE). No part of this software may be copied, modified or
distributed without prior written permission.
