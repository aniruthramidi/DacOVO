# Dacovo v1.4.0 — More tools, same clean Home

Home is unchanged. The 25 new tools live only where they belong:
contextual **More for this parcel** actions on parcel detail, and a
searchable **Account → More tools** hub with progressive disclosure.

## The 25

1. **Gmail periodic auto-import** — opt-in toggle in Gmail/More;
   backend cron endpoint (`/api/cron/gmail-auto-import`, daily on Vercel Hobby
   via `backend/vercel.json`) queues candidates for review. Nothing is
   auto-added; dismissed orders are not resurrected. Needs
   `CRON_SECRET` in backend Production env.
2. **Push registration** — Web Push subscription (when VAPID keys are
   configured) and native Expo token registration stored server-side
   (encrypted payload). Sending starts when VAPID/APNs/FCM/Expo
   provider credentials are configured; the app says so honestly.
3. **Cloud sync** — account parcels sync by tracking ID, newer edit
   wins, deletions propagate as tombstones.
4. **Delivery agent** — save agent name/phone per parcel; Call and
   WhatsApp with a prefilled message. Dacovo never invents a number.
5. **Drop points** — OpenStreetMap search near destination, distance,
   open-map and save-as-preference. No invented places/availability.
6. **Proof of delivery** — photo + signature pad + signer, local only.
7. **Expense & warranty vault** — spend records and warranty expiry.
8. **AI delay + complaint draft** — on-device explanation from status,
   scans and staleness; shareable complaint draft.
9. **Refund tracker** — requested/approved/received/rejected + total due.
10. **Address-label QR maker** — QR generated on-device (`toqr`), no
    address upload; screenshot to print.
11. **CSV import/export** — preview before adding; gift-hidden prices
    export blank.
12. **Seller dashboard & API keys** — shipments, recorded amount, COD
    due; API keys shown once, only HMAC hashes stored, revocable.
    `POST/GET /api/seller/shipments` with `X-Dacovo-Api-Key`.
13. **Live Activity updates** — ActivityKit manager/bridge + Dynamic
    Island UI code; Android ongoing update notification. iOS needs
    the widget/activity target in the native build (see DEVICES.md).
14. **Offline queue** — cloud/push/team/Gmail-review actions queue on
    network/5xx failure and retry; auth/validation errors surface.
15. **Referral** — personal code, claim flow, joined count. No cash
    reward is promised until a funded programme exists.
16. **Customs estimator** — category duty + cess + IGST landed cost,
    labelled indicative.
17. **Carbon estimate** — weight × distance × mode factor, labelled rough.
18. **Delivery-slot reschedule draft** — shareable draft; courier
    acceptance is not faked.
19. **Locker finder/preference** — OSM locker search + saved preference.
20. **Insurance claim draft** — structured draft with document checklist;
    no claim is filed automatically.
21. **Subscriptions** — recurring deliveries, pause/resume, next date.
22. **Gift mode / hide price** — hides amount/COD in detail, COD lists,
    CSV export and watch snapshot.
23. **Siri/Google shortcuts** — deep links, PWA manifest shortcuts,
    Android App Shortcuts plugin, iOS App Intents Swift code.
24. **Watch companion** — watchOS SwiftUI app code + snapshot engine;
    needs a watch target/App Group in Xcode (see DEVICES.md).
25. **Team roles** — owner/admin/member/viewer, email invites, accept
    flow, role-checked team parcels (viewer read-only).

Also included: onboarding footer fix — the fixed dock is hidden during
onboarding (overlay and replay), so dots/back/next are never covered
on desktop or mobile.

## Honest limits / setup still needed

- Backend Production env: `CRON_SECRET` for Gmail cron; VAPID keys for
  Web Push; Expo/APNs/FCM credentials for native push sending;
  Resend/SMTP for email reset; Shiprocket/Ship24/LastScanned keys for
  live rates/tracking fallbacks. Values go only in Vercel env, never
  chat/git/app.
- Fresh native APK/IPA build required for Android shortcuts,
  auto-import listener, widgets/Live Activity/watch targets.
- Courier slot/locker/insurance/pickup actions remain drafts or
  preferences until a courier/aggregator account can accept them.
- Premium remains trial UI until store billing is set up.

## Tests

- Frontend smoke, typecheck, lint, secret scan, web export.
- Backend pytest including v1.4 cloud isolation, push registration,
  hashed seller keys, referral/team roles, Gmail queue/cron guard.
