# Dacovo Roadmap

Every parcel, tracked. This is the clear structure of the project as it
scales: what exists today, what is planned, and the order we build in.

**Legend:** ✅ implemented · 🔜 planned · 💡 later / when scale needs it

**Build order:** Core Tracking → Import → Delivery Help → Shipping/Sending →
Sharing/Family → AI/Smart → Business. Platform/Scale runs underneath all of
it, hardened as users grow. We finish one category properly before starting
the next, and nothing ships that adds clutter or random/demo content.

## 1. Core Tracking

The heart of Dacovo: add a parcel, see exactly where it is.

- ✅ Manual tracking ID add (tracking ID + shipping partner dropdown)
- ✅ Courier auto-suggest from the tracking ID pattern, with partner search
- ✅ Live status, standard ETA ("Arriving in 3–5 days"), progress bar
- ✅ Order tracking page: status headline, origin → destination, share
- ✅ Movement map (OpenStreetMap, no API key): origin, every scan city in
  order, route line, pulsing current city, destination — city-level from
  courier scans, not live GPS; the map moves when the courier scans next
- ✅ Vertical scan timeline, newest first
- ✅ Hourly refresh — only reflects changes; notifies on status change,
  new scan, or city movement
- ✅ Mark as delivered / undo / delete order (deleted IDs never re-import)
- ✅ Order details from email (item, store, order ID, amount, COD) so users
  recognise what is arriving
- 🔜 More couriers and better facility/city parsing as users report gaps

## 2. Import

Getting parcels in without typing — always asking before adding.

- ✅ Gmail auto-import: finds shipping emails, review list, user approves
  what gets added (no flooding, no random orders)
- ✅ Barcode / QR scan of the tracking ID (v1.2.0, PWA testing; release planned 2026-12-26)
- ✅ (v1.3.0) Screenshot import (OCR the tracking ID from an image)
- ✅ (v1.3.0) WhatsApp / SMS parcel import
- ✅ (v1.3.0) Voice add ("Track Delhivery 123…")

## 3. Delivery Help

The last mile: money, OTPs, returns, and scams.

- ✅ (v1.3.0) COD reminder + amount to keep ready
- ✅ (v1.3.0) Delivery OTP vault + reminder
- ✅ (v1.3.0) Return pickup tracking
- ✅ (v1.4.0) Reschedule slot draft + locker/drop-point preference (courier acceptance not faked)
- 🔜 Delivery instructions note (leave at door, neighbour, gate)
- ✅ (v1.3.0) Fake delivery SMS / scam detector
- ✅ (v1.4.0) Delivery-agent call/WhatsApp (user-saved number)

## 4. Shipping / Sending

From tracking parcels to sending them.

- ✅ Shipping cost estimator (from/to pincode or city, weight, dimensions, COD; v1.2.0, PWA testing)
- ✅ Compare couriers by estimated price + speed (in the estimator; live quotes later)
- ✅ (v1.3.0) Pincode serviceability check
- ✅ (v1.3.0) Book pickup / send a parcel
- ✅ (v1.4.0) Nearest courier office / drop point + locker search (OpenStreetMap)
- 💡 Packing guide + box size suggester, weight/dimension check via camera

## 5. Sharing / Family

Parcels are often for someone else.

- ✅ Share a parcel's status from the tracking page
- ✅ (v1.3.0) Share tracking link (public page, no app needed)
- ✅ (v1.3.0) Family sharing (shared parcel list for a household)
- ✅ (v1.3.0) Address book
- ✅ (v1.4.0) Gift mode (hide price, surprise note)

## 6. AI / Smart

Useful estimates, on-device first, privacy always.

- ✅ Dacovo AI: on-device delivery estimate + delay risk, learns locally
  from delivered parcels, no data leaves the phone
- ✅ (v1.3.0) Courier rating + delay report from real delivery history
- ✅ (v1.3.0) Delivery calendar + price-drop alerts
- 💡 AI chat ("Where is my parcel?")
- ✅ (v1.4.0) Expense tracker + warranty vault
- ✅ (v1.4.0) Carbon footprint estimate per parcel

## 7. Business

For small shops and sellers, after the consumer app is solid.

- ✅ (v1.4.0) CSV import/export
- ✅ (v1.4.0) Seller dashboard for small shops
- ✅ (v1.4.0) API for shops (hashed keys)
- ✅ (v1.4.0) Customs duty estimator (indicative)
- ✅ (v1.4.0) Insurance claim draft assistant

## 8. Platform / Scale

Underneath everything: accounts, money, reach, and keeping it fast and safe
as users grow.

- ✅ iOS + Android + PWA from one Expo/React Native codebase
- ✅ Backend on Vercel (FastAPI) + Supabase Postgres, persistent sessions
- ✅ Security: per-user isolation, rate limits, tracking cache, quota guard,
  generic errors, no keys in the app, export/delete my data
- ✅ Themes: Light / Dark / AMOLED black, 10 accent colours, Liquid Glass
- ✅ Support: Telegram + Discord + email in-app (no WhatsApp support)
- ✅ Accounts (v1.3.0) + cloud sync across devices (v1.4.0)
- ✅ (v1.3.0) Premium ₹99 (unlimited, AI priority, no ads)
- ✅ (v1.3.0) Multi-language: Hindi / Telugu / Tamil
- ✅ Home-screen widgets (v1.3.0) + Live Activity updates code (v1.4.0, native target setup in DEVICES.md)
- 🔜 Amazon Appstore + itch.io listings; support email; hosted privacy URL
- 🔜 Google Gmail verification (required before public Gmail use at scale)
- 💡 UPI COD payment inside the app
- ✅ (v1.4.0) Offline queue + Watch companion code; 💡 CarPlay / Android Auto
- 💡 Admin dashboard, analytics, crash logs
- ✅ (v1.4.0) Referral codes (no cash reward promised); 💡 streaks

## Scaling notes

- **Courier data is the bottleneck, not the app.** Tracking providers are
  cached (12 min per parcel), deduplicated, quota-guarded, and rate-limited;
  hourly checks skip delivered parcels and stop on 429. Add provider keys /
  paid tiers only when real usage demands it.
- **Maps stay free until they can't.** OpenStreetMap tiles with attribution
  are fine at current scale; tile requests reveal only the city-level area,
  never a tracking ID, address, or GPS. If usage grows a lot, move to a
  hosted tile provider / MapLibre.
- **Privacy scales with trust.** Gmail is read-only, review-before-add, and
  tokens stay server-side encrypted. Every new import source (SMS, WhatsApp,
  screenshots) must ask before adding and explain what it reads.
- **One codebase, three platforms.** iOS, Android, and PWA share the app;
  native folders exist for store builds. New features must work on all
  three or degrade gracefully (e.g. notifications are native-only).
- **No clutter rule.** Each category adds depth, not noise: no demo content,
  no random orders, no feature that makes the home list harder to read.
- **Versioning.** Minor version per category milestone (v1.1 movement map),
  changelog in [CHANGELOG.md](../CHANGELOG.md), release notes per version in
  this folder.
