# Good First Issues

Beginner-friendly tasks to start contributing to Dacovo. Pick one, comment
on the issue (or ask on [Discord](https://discord.gg/AHTXnRV5Xb)) before
starting, and read [CONTRIBUTING.md](../CONTRIBUTING.md) first.
Categories follow [ROADMAP.md](ROADMAP.md).

---

## 1. Hindi strings prep (Platform / Scale)

- **Scope:** Collect the app's user-facing strings into one typed strings
  file (`src/lib/strings.ts`) with English values, and add a Hindi (`hi`)
  translation for Home, Add parcel and Settings headings. No language
  switcher yet — prep only.
- **Files:** new `src/lib/strings.ts`; touch only the screens you migrate.
- **Acceptance:** migrated screens look identical in English; Hindi values
  present for the listed headings; `npx tsc --noEmit && npx expo lint` pass.

## 2. Courier suggestion tests (Core Tracking)

- **Scope:** Add unit tests for tracking-ID → courier suggestion patterns
  (Ekart FMPC/FMPP/WSR, Amazon TBA, India Post EE…IN, Shadowfax SF,
  Blue Dart 9–11 digits, Shiprocket SR, unknown ID → no suggestion).
- **Files:** `src/lib/courierSuggest.ts` (read), new test file beside it or
  under the existing test setup; no behaviour change unless a test finds a bug.
- **Acceptance:** tests cover each pattern above plus one unknown ID;
  all tests pass; any bug found is reported in the PR, not silently fixed.

## 3. More city aliases (Core Tracking)

- **Scope:** Add well-known locality → city aliases (e.g. Whitefield →
  Bengaluru style) for 10+ Indian localities users actually see in courier
  scans, in both app and backend city lists. Guard: "Delhivery" must never
  match Delhi.
- **Files:** `src/lib/cities.ts`, `backend/app/cities.py`,
  `backend/tests/` (add a case).
- **Acceptance:** app and backend lists stay in sync; new aliases resolve to
  the right city; backend pytest passes; source/reason for each alias in PR.

## 4. Docs screenshots (Platform / Scale)

- **Scope:** Add clean screenshots (Home, parcel page with movement map,
  estimator, scan) to the README/docs using fake/demo-free data — no real
  tracking IDs, names, emails or addresses.
- **Files:** `README.md`, `docs/` images folder you create.
- **Acceptance:** images are readable, dark theme, no personal data;
  README still simple (one small gallery row, not clutter).

## 5. Accessibility labels (Platform / Scale)

- **Scope:** Add `accessibilityLabel` / roles to icon-only buttons (drawer,
  add, scan, refresh, share, theme/accent pickers) and check touch targets.
- **Files:** `src/app/` screens and shared components you touch.
- **Acceptance:** every icon-only button on Home, Add and parcel page has a
  clear label; no visual change; tsc/lint pass; list labelled controls in PR.

## 6. Estimator courier data review (Shipping / Sending)

- **Scope:** Review the shipping estimator's courier rate/speed assumptions
  against publicly listed courier prices; propose corrected ranges with
  sources. Estimates only — never present as live quotes.
- **Files:** `src/lib/shipping.ts`, `backend/app/shipping.py` (keep in sync),
  `backend/tests/test_shipping.py`.
- **Acceptance:** each changed number has a public source link in the PR;
  app/backend values match; shipping tests pass; "estimate only" label stays.

## 7. Scan paste-ID tests (Import)

- **Scope:** Add tests for parsing pasted/scanned text into a tracking ID:
  plain ID, tracking URL, labelled text ("AWB: …"), extra spaces, junk text.
- **Files:** `src/lib/scanId.ts` (read), new test file; no camera code.
- **Acceptance:** tests cover the five cases above; all pass; behaviour
  changes only if a test proves a parsing bug, explained in the PR.

## 8. Empty states polish (Core Tracking)

- **Scope:** Improve empty states (no parcels, no search/filter results,
  Gmail review with nothing new) with one clear line + one action button.
  No demo parcels, no clutter.
- **Files:** `src/app/index.tsx`, `src/app/gmail.tsx` (only empty-state parts).
- **Acceptance:** each empty state explains what to do next; screenshots in
  PR (light + dark); tsc/lint pass.

## 9. README FAQ (Platform / Scale)

- **Scope:** Add a short FAQ to README or `docs/FAQ.md`: why Gmail asks
  before adding, why the map is city-level not live GPS, IPA 7-day refresh,
  estimator accuracy, how to report a wrong courier status.
- **Files:** `README.md` (link only) + new `docs/FAQ.md`.
- **Acceptance:** 5–7 questions, plain English, answers match actual app
  behaviour; README stays simple.

## 10. Backend email parser tests (Import)

- **Scope:** Add parser tests using synthetic shipping-email text (no real
  emails) for two couriers/stores not yet covered, e.g. Xpressbees and
  Shadowfax: tracking ID, courier, item and status extracted correctly;
  promo/OTP emails rejected.
- **Files:** `backend/tests/test_parser.py`, `backend/app/parser.py` only if
  a test proves a bug.
- **Acceptance:** new tests pass with `cd backend && python -m pytest`;
  fixtures are fully synthetic; Python 3.9-compatible.
