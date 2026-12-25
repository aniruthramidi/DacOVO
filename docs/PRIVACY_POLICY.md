# Dacovo Privacy Policy
Last updated: 25 December 2026 · © 2026 Aniruth Reddy

Dacovo helps you track parcels. This policy explains what data is used, why, and the choices you have.

Data you provide
• Tracking IDs and courier names you add manually. These are stored on your device and sent to our server only to fetch live status from the courier.
• If you connect Gmail (optional, read-only): Dacovo searches recent shipping emails (last 45 days) to find orders. You review and approve every order before it is added. Dacovo never sends, deletes, or modifies your email.

Data we process
• Order details found in shipping emails you approve (item, store, order ID, seller, quantity, amount, expected delivery, product image) are stored on your device.
• Your Gmail address and access tokens are stored server-side only, encrypted at rest, to run syncs you request. Tokens are never shown in the app. Sessions expire after 30 days.
• To prevent abuse, our server keeps short-lived rate-limit counters and an audit log of hashed IP addresses with route names and status codes for up to 30 days. It does not log email contents, tracking IDs, or request bodies.
• Tracking lookups are cached on the server for about 12 minutes so repeated refreshes do not hammer couriers.
• Dacovo AI delivery estimates are computed on your device from courier, route, scan timing, and aggregates learned locally from your own delivered parcels (counts and average transit days only). No AI data is sent to us or any AI provider, and estimates are not guarantees. Hourly courier checks (optional, Settings) send only the tracking ID and courier name to fetch status; change notifications are generated locally on your device — no push token or notification content leaves the phone, and lock-screen text hides tracking IDs by default. No advertising, no tracking SDKs, no sale of data. No location tracking — route cities come from courier scan events, not your device GPS.

Third parties
Courier status may be fetched via courier/aggregator services using only the tracking ID and courier name. Email access is via Google APIs; use of Google user data follows the Google API Services User Data Policy, including Limited Use requirements. Data is not used for advertising or shared with data brokers. The parcel-page map uses OpenStreetMap tiles (© OpenStreetMap contributors); tile requests reveal only the city-level area being viewed, never your tracking ID, address, or device location. WhatsApp/SMS import is paste-only by default. On Android only, you may opt in to auto-import: Android then lets Dacovo see notifications from SMS apps and WhatsApp, Dacovo checks each one on your phone for delivery signals (courier, tracking ID, COD, delivery OTP), ignores personal and non-delivery messages (never stored or uploaded), queues matching parcels for your approval — nothing is added automatically — and saves delivery OTPs to the encrypted vault. It is off unless you enable it and grant Notification access, and turning it off clears the waiting queue. On iOS/PWA, paste/share import is the only path because Apple and WhatsApp block apps from reading messages. Pasted text is parsed on your device and you approve what is added. Screenshot import and voice add process images/audio on-device where supported and never upload them. Delivery OTPs you save stay in secure storage on native and AES-GCM-encrypted storage on web/PWA (never plain text), and are shown masked. If you create a Dacovo account, your email, a hashed password is stored server-side; password-reset links use expiring single-use tokens stored only as hashes, and resetting revokes all sessions; guest mode needs no account. Share links carry tracking ID, item, status, ETA and cities inside the link itself — anyone with the link can see those; OTP, COD amount, address, phone and order ID are never included. Camera access is optional and used only to scan parcel barcode/QR tracking IDs on your device; camera images are never uploaded or stored.

v1.4.0 tools
• Optional periodic Gmail import (off unless you turn it on) runs the same read-only shipping-email search on a schedule and queues candidates server-side for your review; nothing is added automatically, and dismissed orders are not queued again. Turning it off stops future checks.
• Optional account cloud sync stores your parcel records server-side under your account so your devices can merge them; guest mode does not sync. Seller shipments, team parcels, referral codes/claims and hashed seller API keys (never the raw key) are stored under the account that created them. Team members see only parcels shared with their team, by role.
• Optional push registration stores your Web Push subscription or native push token encrypted server-side so notifications can be sent when provider credentials are configured. Unregistering deletes it.
• Proof-of-delivery photos/signatures, expense/warranty vault, refunds, subscriptions, drafts, locker preference, agent contact and gift notes are stored on your device unless you explicitly sync/share them. Address-label QR codes are generated on-device. Drop-point/locker search sends only the place query and destination city to OpenStreetMap search — never tracking IDs, addresses or GPS.

Retention
• On-device parcels stay until you delete them or uninstall.
• Gmail sessions expire after 30 days; disconnecting or deleting your data revokes Google access and deletes tokens immediately.
• Rate-limit/audit records are deleted within 30 days; tracking cache within minutes.

Your choices
• Export my data (Settings → Privacy & data) gives you a JSON copy.
• Delete my data (Settings → Privacy & data) disconnects Gmail, revokes Google access, deletes server-side session/parcels, and clears parcels on this device.
• Disconnect Gmail anytime; delete any parcel or clear all parcels in Settings.
• Contact: REPLACE_WITH_SUPPORT_EMAIL for data questions.

Children
Dacovo is not directed at children under 13.

Changes
We will update this policy in the app and at the hosted URL when practices change.
