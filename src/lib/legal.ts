/** In-app legal text. Keep in sync with docs/PRIVACY_POLICY.md and
 * docs/TERMS.md (the hosted copies stores link to). */
export const SUPPORT_EMAIL = "aniruthreddy1@gmail.com";
export const TELEGRAM_URL = "https://t.me/+RLMlovFLmLswMDZl";
export const DISCORD_URL = "https://discord.gg/AHTXnRV5Xb";
/** @deprecated Use SUPPORT_EMAIL. */
export const SUPPORT_EMAIL_PLACEHOLDER = SUPPORT_EMAIL;

export const PRIVACY_POLICY = `Dacovo Privacy Policy
Last updated: 25 December 2026 · © 2026 Aniruth Reddy

Dacovo helps you track parcels. This policy explains what data is used, why, and the choices you have. Dacovo is operated by Aniruth Reddy. Privacy contact: aniruthreddy1@gmail.com. Support: Telegram https://t.me/+RLMlovFLmLswMDZl or email.

## Data you provide and data we process
• Parcels and imports: tracking IDs, courier/store, item, order details, status, route cities, ETA, COD and delivery details you add manually, scan, paste, import from CSV, or approve from Gmail/message/screenshot/voice import. Guest parcels stay on your device. Tracking IDs/courier names are sent to our server and courier/aggregator services only to fetch status. Order details approved from email/import are stored on your device and, only if you use account cloud sync, under your account.
• Account: if you create an account, your name (if given), email, salted one-way password hash, hashed session tokens and account records are stored server-side. Passwords are never stored in plain text. Password-reset links are expiring, single-use and stored only as hashes; resetting revokes sessions. Guest mode needs no account. Email reset only sends when a mail provider is configured on the server.
• Gmail (optional, read-only): if you connect Gmail, Dacovo searches recent shipping emails (last 45 days) for orders and shows candidates for your review. Nothing is added automatically. If you separately turn on periodic Gmail import, the same read-only search runs daily on Vercel Hobby (schedule may change with hosting plan) and queues candidates server-side for review; dismissed candidates are not queued again, and turning it off stops future checks. Dacovo never sends, deletes or modifies email. Your Gmail address and OAuth tokens are stored server-side only, encrypted at rest, and never shown in the app. Sessions expire after 30 days; disconnect/delete revokes Google access and deletes tokens. Use of Google user data follows the Google API Services User Data Policy, including Limited Use. Public Gmail use may require Google verification/CASA; until then it may be limited to test users/beta.
• Android message auto-import (optional, Android only): off unless you enable it and grant Notification access. Dacovo then checks notifications from allowlisted SMS apps and WhatsApp on your phone for delivery signals (courier, tracking ID, COD, delivery OTP). Personal/non-delivery messages are ignored in memory and are never stored or uploaded. Matching parcels wait for your approval; nothing is added automatically. Delivery OTPs may be saved to the encrypted OTP vault. Turning it off clears the waiting queue. iOS/PWA use paste/share import only. Pasted text is parsed on-device.
• Cloud sync, seller, team and referral (optional account features): synced parcel records, seller shipments, team names/memberships/roles/invites/team parcels, referral codes/claims/counts and seller API-key hashes are stored under the creating account. Raw seller API keys are shown once and never stored. Team members can see only parcels shared with their team according to role; viewers cannot change them. Do not share data with a team unless you intend members to see it.
• Push and offline queue (optional): if you register for push, your Web Push subscription or native push token is stored encrypted server-side and used only for Dacovo notifications when provider credentials are configured; unregistering deletes it. Local notifications hide tracking IDs by default. Offline actions you queue (for example sync/review actions) stay on-device until they can be sent to our server.
• Local-only tools: proof-of-delivery photos/signatures/signer, expense/warranty vault, refund records, subscriptions, complaint/slot/insurance/pickup drafts, locker preference, delivery-agent contact, family/address-book entries, price watches, ratings, gift/hide-price notes and OTP vault entries stay on your device unless you explicitly sync, share or export them. OTPs use secure storage on native and AES-GCM-encrypted storage on web/PWA and are shown masked. Address-label QR codes are generated on-device; anyone who scans a label can read what you put on it.
• Camera, screenshot and voice: camera is optional and used only on-device to scan barcode/QR tracking IDs. Screenshot OCR and voice add process image/audio on-device where supported, with paste/type fallback; images/audio are not uploaded by Dacovo.
• Share links: a share link carries tracking ID, courier, item, status, ETA and cities inside the link itself. Anyone with the link can see those fields. OTP, COD amount, address, phone and order ID are not included. Gift/hide-price hides price in the app/exports described in-app but cannot control screenshots or information recipients already have.
• Maps and places: parcel maps use OpenStreetMap tiles (© OpenStreetMap contributors); tile requests reveal the city-level area viewed. Drop-point/locker search sends only the place query and destination city to OpenStreetMap search. Dacovo does not use device GPS for parcel routes; route cities come from courier scans.
• Estimates and Dacovo AI: delivery, shipping, pincode, customs/duty and carbon figures are estimates computed on-device or from the inputs you enter, except labelled live courier rates when configured. Dacovo AI delay explanations/complaint drafts are generated on-device from parcel/scan data and local aggregates; no AI provider receives your data. Estimates are not guarantees or tax/customs advice.
• Security/abuse data: short-lived rate-limit counters and an audit log of hashed IP addresses, route names and status codes may be kept up to 30 days. We do not log email contents, message contents, tracking IDs or request bodies in that audit log. Tracking lookups may be cached about 12 minutes.

## Third parties and sharing
Courier status/rates may be fetched via courier/aggregator services using only the data needed (usually tracking ID/courier, or pincodes/weight/COD for rates). Hosting/database/email/push providers process data only to run Dacovo when configured. We do not sell personal data, use advertising/tracking SDKs, or share data with data brokers. Data may be disclosed if required by law or to protect users/service security. Courier/store names belong to their owners; Dacovo is not affiliated with them.

## Retention, export and deletion
• On-device data stays until you delete it, clear app data or uninstall. Account/cloud/seller/team/referral records stay until deleted through available controls, account deletion, or a verified request, subject to legal/security retention.
• Settings → Privacy & data lets you export a JSON copy of parcels/account data available to the app and delete device + Gmail/server session data. Account → Delete account (password + typing DELETE) deletes the account, sessions, reset/recovery records and associated Gmail/server parcels; device parcels may remain until you clear them. Export before deleting if you need a copy; deletion cannot be undone.
• Gmail sessions expire after 30 days. Rate-limit/audit records are deleted within 30 days; tracking cache within minutes. Backups/logs, if any, are overwritten on provider cycles.

## Your rights and India DPDP
Subject to applicable law, including India's Digital Personal Data Protection Act, 2023 where it applies, you may request access, correction, erasure, withdrawal of consent for optional processing, and grievance redressal by emailing aniruthreddy1@gmail.com. Withdrawing consent stops future optional processing (for example Gmail periodic import, Android notification access or push) but does not affect prior lawful processing or data needed for security/legal reasons. We may verify identity before acting. You may also complain to the relevant authority, including the Data Protection Board of India when applicable.

## Children, security and changes
Dacovo is not directed at children under 13; if local law requires a higher age or guardian consent, use Dacovo only with that consent. We use encryption in transit, hashed passwords/tokens/API keys, encrypted Gmail/push secrets at rest, access controls and rate limits, but no system is perfectly secure. We will update this policy in-app and at the hosted URL when practices change and update the date above.`;

export const TERMS = `Dacovo Terms of Use
Last updated: 25 December 2026 · © 2026 Aniruth Reddy

By using Dacovo (app/PWA/API), operated by Aniruth Reddy, you agree to these terms and the Privacy Policy. Contact: aniruthreddy1@gmail.com. Support: Telegram https://t.me/+RLMlovFLmLswMDZl or email.

## Service and accuracy
• Dacovo shows parcel status, route cities, ETA and order details from couriers, aggregators, shipping emails/messages you approve, and data you enter. Third-party information may be delayed, incomplete or inaccurate and is not a guarantee of delivery, price, serviceability, refund, customs duty/tax, carbon impact or delivery time.
• Shipping/pincode/customs/carbon/AI delay figures are estimates unless clearly labelled live. Live rates, when shown, can change and are subject to courier terms. Customs/carbon outputs are indicative only, not tax, legal or environmental advice.
• Dacovo is not a courier, store, marketplace, insurer or payment provider and is not affiliated with Amazon, Flipkart, Delhivery or other couriers/stores. Courier/store names and marks belong to their owners.

## Imports, accounts and sharing
• Gmail import is optional and read-only; periodic import is separately opt-in, runs daily on Vercel Hobby (schedule may change with hosting plan), queues candidates for review and never auto-adds. Android notification auto-import is optional/off by default and requires Notification access; iOS/PWA use paste/share. You must approve imports and are responsible for checking candidates, including possible scam messages. Never share delivery OTPs with anyone claiming to need them by phone/message.
• Keep account credentials, seller API keys and share links secret. You are responsible for activity under your account/API keys and for data you share with family/team members or anyone with a share/label QR link. Revoke API keys and remove team members promptly if access should end.
• Seller/API/team/referral features must be used only for shipments, people and data you are entitled to manage. Referral counts do not promise cash or rewards unless Dacovo states a specific offer in writing/in-app. Team roles limit in-app actions but cannot prevent a member copying data they can see.

## Drafts, bookings and payments — no fake completion
• Pickup, delivery-slot reschedule, locker, insurance-claim and complaint tools create drafts/preferences for you to review/send through the relevant courier/provider unless Dacovo clearly confirms a completed booking/claim. A draft is not a courier booking, slot change, locker reservation or insurance filing.
• Premium ₹99/trial, where shown, does not charge you unless a real store/payment checkout is presented and you complete it. No payment, refund or COD amount is collected by Dacovo through draft/estimate tools. Refund/expense/warranty records are your own tracking notes, not proof of entitlement.
• Agent call/WhatsApp buttons only open your phone/WhatsApp with a number you saved; Dacovo does not verify the agent or the conversation.

## Acceptable use
• Only track/manage parcels and data you are entitled to. Do not abuse Dacovo, courier, Google, OpenStreetMap or other services; rate limits, caching and abuse controls apply and excessive/automated requests may be blocked.
• Do not access other users' data, probe/bypass security, upload unlawful/malicious content, impersonate others, scrape beyond permitted API use, or use Dacovo unlawfully. Seller API keys are personal to your account and must not be resold/shared.
• You retain rights in data you provide and grant Dacovo permission to process it only to provide, secure and improve the service as described in the Privacy Policy.

## Availability, liability and changes
• Features may be beta, device/browser-dependent, provider-dependent or unavailable (including Gmail public access, push sending, live rates, OCR/voice, widgets/Live Activities/watch/shortcuts and native auto-import). Fresh native builds/targets may be required.
• The service is provided “as is” without warranties to the extent allowed by law. To the extent allowed by law, Dacovo's liability is limited to the amount you paid Dacovo in the previous 12 months (free if you paid nothing), and Dacovo is not liable for courier/store delays, lost parcels, third-party acts, or decisions based on estimates/drafts. Nothing limits liability that cannot legally be limited or your non-waivable consumer rights.
• We may update these terms, suspend abusive accounts/API keys, or change/remove features. Material changes will be posted in-app/hosted with a new date; continued use after they take effect means acceptance. Indian law applies, subject to mandatory local consumer/data-protection rights.`;
