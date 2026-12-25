# Dacovo devices: Live Activity, shortcuts, watch

## Deep links (work everywhere)

- `trackly://shortcut?action=add` — Add parcel
- `trackly://shortcut?action=track&trackingId=ABC12345` — Add prefilled
- `trackly://shortcut?action=cod` — Delivery/COD
- `trackly://shortcut?action=gmail` — Gmail review
- `trackly://shortcut?action=more` — More tools

PWA manifest shortcuts use the same actions. Android App Shortcuts and
iOS App Intents are generated/copied by `plugins/withShortcuts.js` on
`expo prebuild` (Android `res/xml/shortcuts.xml`; iOS
`DacovoAppIntents.swift`). Google Assistant can open the Android
shortcuts/deep links; Siri uses the App Intents phrases
"Add a parcel in Dacovo" and "Check COD due in Dacovo".

## iOS Live Activity

Code: `ios/Trackly/DacovoLiveActivity.swift`,
`ios/Trackly/DacovoLiveActivityBridge.m`,
`ios/TracklyWidget/DacovoWidget.swift` (widget + Live Activity UI).

One-time Xcode setup:

1. Add the two `DacovoLiveActivity*` files to the main app target.
2. Create a Widget Extension target (include Live Activity), add
   `DacovoWidget.swift`, and enable the same App Group as the app.
3. `NSSupportsLiveActivities` is already set via `app.json`.
4. Build on a real iPhone (iOS 16.2+). Start/update from parcel →
   More → Live Activity / watch.

Until that target is in the build, the app saves the payload and tells
the user the native target is missing. Android posts an ongoing update
notification instead.

## Watch companion

Code: `watchos/DacovoWatchApp.swift`. The phone writes a snapshot
(active, out today, COD count, headline, subline) via
`src/lib/v14.ts` `watchSnapshot()`.

One-time Xcode setup: create a watchOS App target, add the Swift file,
enable App Group `group.com.aniruthreddy.trackly` on phone + watch,
and write the snapshot JSON to that shared defaults key
`dacovo.watchSnapshot` from the phone target. Until then, More →
Devices shows and refreshes the snapshot on the phone.

## Push

- Web: service worker push/notificationclick handlers are in
  `public/sw.js`. Registration needs `VAPID_PUBLIC_KEY` +
  `VAPID_PRIVATE_KEY` (+ `VAPID_SUBJECT`) in backend env.
- Native: Expo push token registration is stored server-side
  (encrypted). Sending needs Expo/APNs/FCM credentials in backend env
  and a production native build (not Expo Go).
