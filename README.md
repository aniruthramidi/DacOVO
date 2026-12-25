<p align="center">
  <img src="https://trackly-pwa.vercel.app/icons/icon-512.png" alt="Xkargo logo" width="96" />
</p>

<h1 align="center">Xkargo</h1>

<p align="center">
  Track all your parcels in one place — iOS, Android and web.<br />
  Add a tracking ID, or let Xkargo find your orders from Gmail.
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
  before you send. Estimate only, not a live quote.
- 📷 **Barcode / QR scan** — scan a label to add a parcel; on-device only.
- 🤖 **Xkargo AI** — on-device delivery estimate and delay risk.
- 🎨 **Your look** — Light / Dark / AMOLED black, 10 accent colours,
  Liquid Glass toggle.
- 🔒 **Private by design** — your parcels are yours alone; export or delete
  your data anytime from Settings.

## ⬇️ Download

**[⬇️ Download Xkargo — latest release](https://github.com/aniruthramidi/XkargO/releases/latest)**

Current version: **v1.2.0** (in PWA testing; release planned 2026-12-26) —
see [CHANGELOG.md](CHANGELOG.md) and
[release notes](docs/RELEASE_NOTES_v1.2.0.md).

| Platform | Link |
|---|---|
| 🌐 Web / PWA (any phone) | [**Open Xkargo**](https://trackly-pwa.vercel.app) |
| 🤖 Android | [**Xkargo.apk**](https://github.com/aniruthramidi/XkargO/releases/download/v1.0.0/Xkargo.apk) |
| 🍎 iPhone / iPad | [**Xkargo.ipa**](https://github.com/aniruthramidi/XkargO/releases/download/v1.0.0/Xkargo.ipa) |
| 🎬 iOS install tutorial | [**Watch the video**](https://github.com/aniruthramidi/XkargO/releases/download/v1.0.0/xkargo-ipa-install-tutorial-screenrec.mp4) |

## Install

- **PWA (easiest):** open [trackly-pwa.vercel.app](https://trackly-pwa.vercel.app)
  → iPhone Safari: Share → **Add to Home Screen** · Android Chrome:
  **Install app**.
- **Android APK:** download `Xkargo.apk`, tap it, allow
  **Install unknown apps**, then Install.
- **iOS IPA:** the IPA is unsigned, so install it with AltStore/SideStore
  using your own Apple ID (refreshes every 7 days). Full step-by-step:
  [detailed IPA guide](docs/DOWNLOAD.md#-ios--install-the-ipa-detailed-guide)
  or watch the [tutorial video](https://github.com/aniruthramidi/XkargO/releases/download/v1.0.0/xkargo-ipa-install-tutorial-screenrec.mp4).

More detail: [docs/DOWNLOAD.md](docs/DOWNLOAD.md) ·
Support: [Discord](https://discord.gg/AHTXnRV5Xb) ·
[Privacy](https://trackly-pwa.vercel.app/privacy.html)

## Tech stack

- **App:** Expo / React Native + TypeScript (iOS, Android, web/PWA)
- **Backend:** FastAPI (Python), hosted on Vercel
- **Database:** Supabase Postgres

## Adding new features

Ideas and bug reports are welcome — open an
[issue](https://github.com/aniruthramidi/XkargO/issues) or ask on
[Discord](https://discord.gg/AHTXnRV5Xb).

Want to build a feature yourself?

```bash
git clone https://github.com/aniruthramidi/XkargO.git
cd XkargO
npm install --legacy-peer-deps
npx expo start -c        # scan the QR code with Expo Go
```

Backend (optional, the app uses the live one by default):

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Keep changes small and focused, match the existing style, and check your work
before opening a pull request:

```bash
npx tsc --noEmit && npx expo lint
cd backend && python -m pytest
```

See the [roadmap](docs/ROADMAP.md) for the project structure, what's built,
and what's next.

## Licence

Proprietary — © 2026 Aniruth Reddy. All rights reserved.
See [LICENSE](LICENSE). No part of this software may be copied, modified or
distributed without prior written permission.
