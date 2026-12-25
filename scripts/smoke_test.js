#!/usr/bin/env node
/* Frontend smoke tests (no jest): transpile the pure TS libs with the
 * project's TypeScript, stub AsyncStorage/react-native, and exercise
 * import parsing, scam check, share-payload allowlist, plus static
 * dock/select invariants. Run: npm run test:smoke */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const cache = new Map();
const stubs = {
  "@react-native-async-storage/async-storage": {
    __esModule: true,
    default: { getItem: async () => null, setItem: async () => {},
      removeItem: async () => {}, multiRemove: async () => {},
      getAllKeys: async () => [] },
  },
  "react-native": { Platform: { OS: "web" }, NativeModules: {} },
  "expo-constants": { __esModule: true, default: { expoConfig: {} } },
  "expo-notifications": {
    requestPermissionsAsync: async () => ({ granted: false }),
    getExpoPushTokenAsync: async () => ({ data: "ExponentPushToken[x]" }),
    scheduleNotificationAsync: async () => {},
    dismissNotificationAsync: async () => {},
  },
  "expo-crypto": { getRandomBytesAsync: async () => new Uint8Array(32) },
};

function load(file) {
  const abs = path.resolve(file);
  if (cache.has(abs)) return cache.get(abs).exports;
  const src = fs.readFileSync(abs, "utf8");
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  cache.set(abs, mod);
  const localRequire = (id) => {
    if (stubs[id]) return stubs[id];
    if (id.startsWith(".")) {
      const base = path.join(path.dirname(abs), id);
      for (const cand of [base + ".ts", base + ".tsx", base]) {
        if (fs.existsSync(cand)) return load(cand);
      }
    }
    return require(id);
  };
  new Function("require", "module", "exports", js)(
    localRequire, mod, mod.exports);
  return mod.exports;
}

const features = load(path.join(root, "src/lib/features.ts"));
let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log("ok -", name); };

// Import parser: labelled ID, courier, COD, OTP extracted; OTP/phone
// never mistaken for a tracking ID.
check("import parses Delhivery SMS", () => {
  const out = features.parseImportText(
    "Delhivery: your parcel AWB 1234567890123 is out for delivery. " +
    "COD Rs 499. Delivery OTP is 4821. Track: https://www.delhivery.com/track/1234567890123");
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].trackingId, "1234567890123");
  assert.strictEqual(out[0].courier, "Delhivery");
  assert.strictEqual(out[0].otp, "4821");
  assert.ok(out[0].codAmount.includes("499"));
});
check("import ignores phone/OTP-only text", () => {
  const out = features.parseImportText(
    "Call 9876543210. Your OTP is 123456. Do not share it.");
  assert.strictEqual(out.length, 0);
});
check("scam detector flags OTP-share lure", () => {
  const r = features.scamCheck(
    "Urgent: share your OTP now or parcel blocked. Pay fee at http://x.xyz");
  assert.strictEqual(r.level, "danger");
  assert.ok(r.reasons.length >= 2);
});
check("scam detector passes normal delivery SMS", () => {
  const r = features.scamCheck(
    "Ekart: FMPC12345678 out for delivery today.");
  assert.strictEqual(r.level, "safe");
});

// Share payload allowlist: no OTP/COD/address/phone/orderId/amount.
check("share payload excludes sensitive fields", () => {
  const parcel = { id: "1", trackingId: "ABC123456", courier: "DTDC",
    item: "Shoes", status: "shipped", source: "manual", eta: "",
    timeline: [], originCity: "Mumbai", destinationCity: "Hyderabad",
    currentCity: "Pune", codAmount: "₹999", amount: "₹1999",
    orderId: "ORD-SECRET", store: "Amazon" };
  const raw = features.sharePayload(parcel);
  const json = Buffer.from(
    raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  for (const leak of ["999", "1999", "ORD-SECRET", "cod", "otp", "address"]) {
    assert.ok(!json.toLowerCase().includes(leak), `leaked ${leak}: ${json}`);
  }
  const parsed = features.parseSharePayload(raw);
  assert.strictEqual(parsed.t, "ABC123456");
  assert.strictEqual(parsed.c, "DTDC");
  assert.ok(features.SHARE_LINK_WARNING.includes("Anyone with this link"));
});

// Dock invariants: fixed on web, absolute native, all five items.
check("dock is stationary with five items", () => {
  const dock = fs.readFileSync(
    path.join(root, "src/components/Dock.tsx"), "utf8");
  assert.ok(dock.includes('position: "fixed"'), "web dock must be fixed");
  assert.ok(dock.includes('position: "absolute"'), "native dock absolute");
  for (const label of ["Home", "Import", "Add", "Shipping", "Account"]) {
    assert.ok(dock.includes(`label: "${label}"`), `dock missing ${label}`);
  }
  assert.ok(dock.includes("DOCK_HEIGHT = 60"));
  assert.ok(dock.includes("DOCK_CLEARANCE = 120"));
  // Icons only: no visible text labels, accessibility labels kept.
  assert.ok(!dock.includes("<Text"), "dock must not render text labels");
  assert.ok(dock.includes("accessibilityLabel"), "a11y labels kept");
  assert.ok(dock.includes('DOCK_ADD_RED = "#E53935"'), "red center +");
  assert.ok(dock.includes("activeIcon"), "filled active dock icons");
  const ui = fs.readFileSync(path.join(root, "src/components/ui.tsx"), "utf8");
  assert.ok(ui.includes("CARD_SHADOW") && ui.includes("shadowOpacity: 0.18"),
    "card shadows present");
  const homeSrc = fs.readFileSync(path.join(root, "src/app/index.tsx"), "utf8");
  assert.ok((homeSrc.match(/\.\.\.CARD_SHADOW/g) || []).length >= 2,
    "parcel + stat card shadows");
  const layout = fs.readFileSync(
    path.join(root, "src/app/_layout.tsx"), "utf8");
  assert.ok(!layout.includes("AccountButton"),
    "no top-right profile icon; Account via dock/drawer");
  const onboarding = fs.readFileSync(
    path.join(root, "src/components/Onboarding.tsx"), "utf8");
  assert.ok(onboarding.includes("const stops = [0.2, 0.4, 0.6, 0.8]"),
    "route stops evenly spaced");
  assert.ok(onboarding.includes("marginHorizontal: 36"),
    "route line clear of shop/home");
  // Dock is always liquid glass: blur + translucent fill.
  assert.ok(dock.includes("<GlassBackdrop />"), "dock glass backdrop");
  assert.ok(dock.includes("rgba(22,26,30,0.55)"), "translucent dark fill");
  assert.ok(dock.includes("rgba(255,255,255,0.55)"), "translucent light fill");
  const glass = fs.readFileSync(
    path.join(root, "src/components/Glass.tsx"), "utf8");
  assert.ok(glass.includes("BlurView"), "real blur backdrop");
  assert.ok(!glass.includes("force"), "no glass on/off switch left");
  // Liquid Glass toggle removed entirely; glass always on surfaces.
  const settings = fs.readFileSync(
    path.join(root, "src/app/settings.tsx"), "utf8");
  const theme = fs.readFileSync(
    path.join(root, "src/lib/theme.tsx"), "utf8");
  assert.ok(!settings.includes('accessibilityLabel="Liquid Glass"'),
    "no Liquid Glass toggle in Settings");
  assert.ok(settings.includes("Liquid Glass is always on"));
  for (const dead of ["liquidGlass", "setLiquidGlass", "GLASS_KEY",
      "trackly.liquidGlass"]) {
    assert.ok(!theme.includes(dead) && !settings.includes(dead),
      `dead glass setting code: ${dead}`);
  }
  assert.ok(theme.includes("Liquid Glass is always on"));
  assert.ok(theme.includes('surface: "rgba(24,28,32,0.55)"'),
    "translucent glass surfaces");
  assert.ok(theme.includes('surface: "rgba(255,255,255,0.55)"'),
    "translucent light glass surfaces");
});

// Select invariants: select-all selects exactly the shown parcels,
// bulk actions + accessibility labels exist.
check("select-all + bulk actions wired", () => {
  const home = fs.readFileSync(path.join(root, "src/app/index.tsx"), "utf8");
  assert.ok(home.includes("setSelected(new Set(shown.map((x) => x.id)))"),
    "select all must select shown parcels");
  assert.ok(home.includes('accessibilityLabel="Select all"'));
  assert.ok(home.includes('accessibilityLabel="Clear selection"'));
  for (const a of ['"delivered"', '"share"', '"delete"']) {
    assert.ok(home.includes(a), `bulk action ${a} missing`);
  }
});

// OTP vault: web path must encrypt, never plaintext-fallback.
check("otp vault web encryption present", () => {
  const src = fs.readFileSync(path.join(root, "src/lib/features.ts"), "utf8");
  assert.ok(src.includes("AES-GCM"));
  assert.ok(src.includes("otpVault.enc.v2"));
  assert.ok(src.includes("not saved in plain text"));
});

// City autocomplete: prefix, alias, contains, fuzzy, pincode, expanded list.
const cities = load(path.join(root, "src/lib/cities.ts"));
check("city suggestions rank prefix/alias/fuzzy/pin", () => {
  const names = (q) => cities.suggestCities(q).map((s) => s.city.name);
  assert.strictEqual(names("hyd")[0], "Hyderabad");
  assert.strictEqual(names("bang")[0], "Bengaluru");
  assert.strictEqual(names("bombay")[0], "Mumbai");
  assert.ok(names("derab").includes("Hyderabad"), "contains match");
  assert.strictEqual(names("hyderbad")[0], "Hyderabad", "fuzzy typo");
  assert.strictEqual(names("banglore")[0], "Bengaluru", "fuzzy alias");
  assert.strictEqual(names("560")[0], "Bengaluru", "pincode prefix");
  assert.strictEqual(names("war")[0], "Warangal", "expanded list");
  assert.strictEqual(names("vizag")[0], "Visakhapatnam");
  assert.ok(cities.CITIES.length >= 190, "city list expanded");
  const hyd = cities.suggestCities("hyd")[0].city;
  assert.strictEqual(hyd.state, "Telangana");
  assert.strictEqual(hyd.pin, "500001");
  assert.deepStrictEqual(names("zzzz"), []);
});
check("city autocomplete wired into every city input", () => {
  const est = fs.readFileSync(path.join(root, "src/app/estimate.tsx"), "utf8");
  const tools = fs.readFileSync(path.join(root, "src/app/tools.tsx"), "utf8");
  const field = fs.readFileSync(
    path.join(root, "src/components/CityField.tsx"), "utf8");
  assert.strictEqual((est.match(/<CityField/g) || []).length, 2, "estimator from/to");
  assert.ok((tools.match(/<CityField/g) || []).length >= 5,
    "address city + pincode x2 + compare/pickup from/to");
  assert.ok(tools.includes('fill="pin"'), "pincode fields fill pincode");
  assert.ok(field.includes("accessibilityHint"));
  assert.ok(field.includes("accessibilityRole=\"button\""));
  assert.ok(!field.includes("position: \"absolute\""), "no overlay over dock");
});

// Account deletion: visible in Account + Settings, password + DELETE.
check("delete account guarded + in account/settings", () => {
  const comp = fs.readFileSync(
    path.join(root, "src/components/DeleteAccount.tsx"), "utf8");
  const account = fs.readFileSync(path.join(root, "src/app/account.tsx"), "utf8");
  const settings = fs.readFileSync(path.join(root, "src/app/settings.tsx"), "utf8");
  const auth = fs.readFileSync(path.join(root, "src/lib/auth.ts"), "utf8");
  assert.ok(account.includes("<DeleteAccountSection"));
  assert.ok(settings.includes("<DeleteAccountSection"));
  assert.ok(comp.includes('confirmation !== "DELETE"'));
  assert.ok(comp.includes("Current password"));
  assert.ok(comp.includes("secureTextEntry"));
  assert.ok(auth.includes('"/api/auth/delete", { password, confirmation }'));
  assert.ok(auth.includes("setGuest(true)"), "guest after delete");
});

// UX pass: home search/filter/undo/menu, floating feedback, no dead ends.
check("ux pass invariants", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const home = read("src/app/index.tsx");
  const ui = read("src/components/ui.tsx");
  const layout = read("src/app/_layout.tsx");
  const tools = read("src/app/tools.tsx");
  const gmail = read("src/app/gmail.tsx");
  const imp = read("src/app/import.tsx");
  const account = read("src/app/account.tsx");
  const settings = read("src/app/settings.tsx");
  const scan = read("src/app/scan.tsx");
  const drawer = read("src/components/AppDrawer.tsx");
  const add = read("src/app/add.tsx");
  // Home: search, shipped filter includes ordered/exception, undo delete,
  // bottom-sheet menu instead of web prompt, sticky bulk bar.
  assert.ok(home.includes("Search item, courier or tracking ID"));
  assert.ok(home.includes('"ordered", "shipped", "exception"'));
  assert.ok(home.includes("\"Undo\""));
  assert.ok(home.includes("unblockTrackingId"));
  assert.ok(home.includes("Open parcel"));
  assert.ok(!home.includes("Mark delivered / share / delete?"));
  // Global: toast above dock, password eye, keyboard avoiding.
  assert.ok(ui.includes("FloatingNotice"));
  assert.ok(ui.includes("eye-outline"));
  assert.ok(layout.includes("KeyboardAvoidingView"));
  // No duplicate in-page H1 under the stack header.
  for (const src of [imp, tools, account, gmail]) {
    assert.ok(!src.includes("pg.h1"), "no duplicate H1");
  }
  // Tools: rating replaces, confirm removals, floating feedback.
  assert.ok(tools.includes("ratings.filter((r) => r.trackingId !== p.trackingId)"));
  assert.ok(tools.includes("confirmRemove"));
  assert.ok(tools.includes("FloatingNotice"));
  assert.ok(tools.includes("Free trial already used"));
  // Import: already-tracked marked + select all; Gmail confirm + sticky view.
  assert.ok(imp.includes("Already tracked"));
  assert.ok(imp.includes("Select all"));
  assert.ok(gmail.includes("confirmDisconnect"));
  assert.ok(gmail.includes('actionLabel="View parcels"'));
  // Account/settings/scan/drawer dead ends removed.
  assert.ok(account.includes("Email me a reset link"));
  assert.ok(!settings.includes("Link coming soon"));
  assert.ok(!drawer.includes("Link coming soon"));
  assert.ok(scan.includes("enableTorch"));
  assert.ok(scan.includes("onSubmitEditing={() => accept(manual)}"));
  assert.ok(add.includes("Open tracked parcel"));
});

// Android auto-import: delivery gate, personal ignored, OTP-only,
// scam guard, native/plugin/UI wiring, privacy disclosure.
const autoImport = load(path.join(root, "src/lib/autoImport.ts"));
check("auto-import classifies delivery vs personal", () => {
  const delivery = autoImport.classifyAutoImportText(
    "Delhivery: AWB 1234567890123 out for delivery. COD Rs 499. Delivery OTP 4821");
  assert.strictEqual(delivery.relevant, true);
  assert.strictEqual(delivery.candidates[0].trackingId, "1234567890123");
  assert.strictEqual(delivery.candidates[0].otp, "4821");
  const personal = autoImport.classifyAutoImportText(
    "Hi! Dinner at 8? My new number is 9876543210, code 1234 for the gate");
  assert.strictEqual(personal.relevant, false, "personal chat ignored");
  assert.strictEqual(personal.candidates.length, 0);
  const bank = autoImport.classifyAutoImportText(
    "Your bank OTP is 778899. Do not share it with anyone.");
  assert.strictEqual(bank.relevant, false, "bank OTP is not delivery");
  const otpOnly = autoImport.classifyAutoImportText(
    "Ekart delivery partner is nearby. Share delivery OTP 1357 at door.");
  assert.strictEqual(otpOnly.relevant, true);
  assert.strictEqual(otpOnly.otpOnly, "1357");
  const scam = autoImport.classifyAutoImportText(
    "Urgent: parcel blocked, share your OTP now and pay fee at http://x.xyz AWB 1234567890123");
  assert.strictEqual(scam.scamLevel, "danger");
});
check("auto-import native + plugin + UI wired, off by default", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const listener = read("plugins/autoimport/DeliveryNotificationListener.kt");
  const store = read("plugins/autoimport/AutoImportStore.kt");
  const plugin = read("plugins/withAutoImport.js");
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  const mainApp = read(
    "android/app/src/main/java/com/aniruthreddy/trackly/MainApplication.kt");
  const appJson = read("app.json");
  const card = read("src/components/AutoImportCard.tsx");
  const imp = read("src/app/import.tsx");
  const settings = read("src/app/settings.tsx");
  const layout = read("src/app/_layout.tsx");
  const legal = read("src/lib/legal.ts");
  for (const pkg of ["com.whatsapp", "com.whatsapp.w4b",
      "com.google.android.apps.messaging",
      "com.samsung.android.messaging"]) {
    assert.ok(listener.includes(pkg), `allowlist missing ${pkg}`);
  }
  assert.ok(listener.includes("NotificationListenerService"));
  assert.ok(listener.includes("looksLikeDelivery"));
  assert.ok(store.includes("getBoolean(KEY_ENABLED, false)"),
    "off by default");
  assert.ok(store.includes("MAX_ITEMS = 50"), "queue capped");
  assert.ok(plugin.includes("BIND_NOTIFICATION_LISTENER_SERVICE"));
  assert.ok(plugin.includes("add(AutoImportPackage())"));
  assert.ok(manifest.includes("DeliveryNotificationListener"));
  assert.ok(mainApp.includes("add(AutoImportPackage())"));
  assert.ok(appJson.includes("./plugins/withAutoImport.js"));
  // Committed android Kotlin matches the plugin sources.
  for (const f of ["AutoImportStore.kt", "DeliveryNotificationListener.kt",
      "AutoImportModule.kt", "AutoImportPackage.kt"]) {
    assert.strictEqual(
      read(`android/app/src/main/java/com/aniruthreddy/trackly/autoimport/${f}`),
      read(`plugins/autoimport/${f}`), `${f} drifted from plugin source`);
  }
  assert.ok(card.includes("Open Notification access settings"));
  assert.ok(card.includes("AUTO_IMPORT_PRIVACY"));
  assert.ok(card.includes("Apple and WhatsApp block"));
  assert.ok(imp.includes("<AutoImportCard"));
  assert.ok(imp.includes("Waiting for review"));
  assert.ok(settings.includes("<AutoImportCard showReview"));
  assert.ok(layout.includes("processAutoImportQueue"));
  assert.ok(layout.includes('state === "active"'), "drain on foreground");
  assert.ok(legal.includes("Android message auto-import"));
  // Legal surfaces stay synced for v1.4 + daily Hobby cron.
  for (const f of ["docs/PRIVACY_POLICY.md", "docs/TERMS.md",
      "public/privacy.html", "public/terms.html", "docs/STORE_LISTING.md"]) {
    const text = read(f);
    assert.ok(text.includes("aniruthreddy1@gmail.com"), `${f} support email`);
    assert.ok(!text.includes("REPLACE_WITH_SUPPORT_EMAIL"), `${f} placeholder`);
  }
  assert.ok(legal.includes("25 December 2026"));
  assert.ok(legal.includes("daily on Vercel Hobby"));
  assert.ok(legal.includes("Digital Personal Data Protection Act"));
  assert.ok(read("backend/vercel.json").includes('"schedule": "0 3 * * *"'));
  assert.ok(!legal.includes("never reads your messages automatically"));
  // Clean legal URLs must win over the SPA catch-all rewrite.
  const pwaVercel = JSON.parse(read("vercel.json"));
  assert.deepStrictEqual(pwaVercel.rewrites.slice(0, 5), [
    { source: "/privacy", destination: "/privacy.html" },
    { source: "/privacy/", destination: "/privacy.html" },
    { source: "/terms", destination: "/terms.html" },
    { source: "/terms/", destination: "/terms.html" },
    { source: "/(.*)", destination: "/index.html" },
  ]);
});

// Back buttons: plain red "<" chevron, no circle, every non-home route.
check("plain chevron back on all non-home routes", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const btn = read("src/components/BackButton.tsx");
  const layout = read("src/app/_layout.tsx");
  const parcel = read("src/app/parcel/[id].tsx");
  assert.ok(btn.includes('BACK_RED = "#FF2E2E"'), "hot red accent");
  assert.ok(btn.includes('name="chevron-back"'), "just a < chevron");
  assert.ok(!btn.includes("borderRadius") && btn.includes("borderWidth: 0"),
    "no circle/ring/pill around back");
  assert.ok(btn.includes('accessibilityLabel="Back"'));
  assert.ok(btn.includes("router.navigate(\"/\")"), "fallback home");
  assert.ok(layout.includes("headerLeft: () => <BackButton />"),
    "default header back");
  assert.ok(layout.includes("headerBackVisible: false"),
    "no duplicate native back");
  assert.ok(layout.includes("headerLeft: () => <HamburgerButton />"),
    "home keeps hamburger");
  assert.ok(parcel.includes("s.backBtn"), "parcel back matches");
  // Invisible padding: chevron/hamburger clear of the screen edge.
  assert.ok(btn.includes("marginLeft: 12") && btn.includes("paddingLeft: 8"),
    "back padded away from edge");
  const drawer = read("src/components/AppDrawer.tsx");
  assert.ok(drawer.includes("marginLeft: 12") &&
    drawer.includes("paddingLeft: 8"), "hamburger padded away from edge");
  assert.ok(read("src/components/Onboarding.tsx").includes("paddingLeft: 6"),
    "onboarding back padded");
});

// Support: Telegram + Discord + email, no WhatsApp support; About in Account.
check("telegram support, no whatsapp support, about under account", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const legal = read("src/lib/legal.ts");
  assert.ok(legal.includes("https://t.me/+RLMlovFLmLswMDZl"), "telegram url");
  assert.ok(legal.includes('SUPPORT_EMAIL = "aniruthreddy1@gmail.com"'));
  for (const f of ["src/components/AppDrawer.tsx", "src/app/settings.tsx"]) {
    const src = read(f);
    assert.ok(src.includes("Telegram"), `${f} telegram support`);
    assert.ok(src.includes("SUPPORT_EMAIL"), `${f} support email visible`);
    assert.ok(src.includes("mailto:"), `${f} email tappable`);
    assert.ok(!/whatsapp/i.test(src.split("Support")[1] ?? "") ||
      f.endsWith("settings.tsx"), `${f} no whatsapp support row`);
  }
  const drawer = read("src/components/AppDrawer.tsx");
  const accountGroup = drawer.split('title: "Account"')[1].split("]},")[0];
  assert.ok(accountGroup.includes('label: "About"'),
    "About under Account category in drawer");
  assert.ok(!drawer.includes("s.footer"), "no About footer outside Account");
  assert.ok(read("src/app/account.tsx").includes('title="About"'),
    "About in Account hub");
  // Version display: app.json config is source of truth (web Constants
  // reports Expo default 1.0.0 live, so never display it).
  const appVersion = read("src/lib/appVersion.ts");
  assert.ok(appVersion.includes('from "../../app.json"') &&
    appVersion.includes("appConfig.expo.version"),
    "APP_VERSION reads app.json expo.version");
  for (const f of ["src/app/account.tsx", "src/app/settings.tsx",
      "src/components/AppDrawer.tsx"]) {
    const src = read(f);
    assert.ok(src.includes("APP_VERSION"), `${f} uses APP_VERSION`);
    assert.ok(!src.includes("expoConfig?.version"),
      `${f} does not display Constants version`);
    assert.ok(!src.includes('"1.0.0"') && !src.includes('"1.3.0"'),
      `${f} no stale hardcoded version`);
  }
  const home = read("src/app/index.tsx");
  assert.ok(home.includes("backgroundColor: c.solidSurface"),
    "parcel sheet opaque solid, no glass");
  assert.ok(home.includes("paddingBottom: 104") &&
    home.includes("zIndex: 100"), "sheet above dock, Cancel clear");
  assert.ok((home.match(/userSelect: "none"/g) || []).length >= 6 &&
    home.includes("WebkitTouchCallout"),
    "no text selection/callout in sheet + cards");
  assert.ok(read("src/lib/theme.tsx").includes("solidSurface"),
    "opaque solidSurface theme colour");
  for (const f of ["README.md", "docs/STORE_LISTING.md",
      "docs/PRIVACY_POLICY.md", "docs/TERMS.md", "public/privacy.html",
      "public/terms.html"]) {
    assert.ok(read(f).includes("t.me/+RLMlovFLmLswMDZl"),
      `${f} telegram support`);
  }
});

// Email reset: link UI, no recovery-code UI, honest setup state.
check("email password reset wired, codes UI removed", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const account = read("src/app/account.tsx");
  const auth = read("src/lib/auth.ts");
  const reset = read("src/app/reset-password.tsx");
  const mailer = read("backend/app/mailer.py");
  const main = read("backend/app/main.py");
  const env = read("backend/.env.example");
  assert.ok(!account.includes("recovery"), "no recovery-code UI");
  assert.ok(account.includes("requestPasswordReset"));
  assert.ok(account.includes("isn't set up on the server yet"));
  assert.ok(auth.includes("/api/auth/forgot-password"));
  assert.ok(auth.includes("/api/auth/reset-password-token"));
  assert.ok(auth.includes("emailResetConfigured"));
  assert.ok(reset.includes("resetPasswordWithToken"));
  assert.ok(reset.includes("useLocalSearchParams"));
  for (const v of ["RESEND_API_KEY", "SMTP_HOST", "MAIL_FROM",
      "APP_BASE_URL", "RESET_TOKEN_TTL_MINUTES"]) {
    assert.ok(mailer.includes(v) && env.includes(v), `env ${v} documented`);
  }
  assert.ok(main.includes('"emailResetConfigured"'));
  assert.ok(main.includes("/api/auth/forgot-password"));
  // Hidden backend compat only.
  assert.ok(main.includes("/api/auth/reset-password\""));
});

// Onboarding: animated steps, persistence, replay, red back.
check("animated onboarding first launch + replay", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const comp = read("src/components/Onboarding.tsx");
  const lib = read("src/lib/onboarding.ts");
  const layout = read("src/app/_layout.tsx");
  const settings = read("src/app/settings.tsx");
  assert.ok(comp.includes("CubeRoute"), "welcome route animation");
  assert.ok(comp.includes("Animated.loop"));
  assert.ok(comp.includes("Connect Gmail"));
  assert.ok(comp.includes("ACCENT_OPTIONS"), "accent picker");
  assert.ok(comp.includes("setPreference"), "theme picker");
  assert.ok(comp.includes("AutoImportCard"), "Android permission step");
  assert.ok(comp.includes("IPHONE_SHORTCUT_STEPS"), "iPhone guide");
  assert.ok(comp.includes("Skip onboarding"));
  assert.ok(comp.includes("BACK_RED"), "hot red back accent");
  assert.ok(comp.includes('name="chevron-back"'), "onboarding plain <");
  assert.ok(comp.includes("step > 0 ? ("), "back top-left slides 2-4");
  assert.ok(!comp.includes('name="arrow-back"'), "no circled back");
  // Slides fill the full height, distributed — no empty bottom half.
  assert.ok(comp.includes('justifyContent: "space-between"'),
    "slide blocks distributed top-to-bottom");
  assert.ok(comp.includes(
    "<FadeIn key={step} style={{ flexGrow: 1, flexShrink: 0 }}>"),
    "slide fills scroll height without shrinking under footer");
  // Footer dots clear slide content on every slide (step 4 Open
  // Import): scroll bottom padding + solid padded footer outside it.
  assert.ok(comp.includes("paddingBottom: 36"),
    "scroll bottom padding clears footer dots");
  assert.ok(comp.includes("paddingTop: 16, backgroundColor: colors.bg"),
    "footer dots on solid padded bar");
  assert.ok(comp.includes('"Finish"') && comp.includes('"Next"'));
  assert.ok(lib.includes("dacovo.onboarding.v1"), "persisted");
  assert.ok(lib.includes("saveOnboardingDone"));
  assert.ok(layout.includes("loadOnboarding"), "first launch check");
  assert.ok(layout.includes('pathname === "/share"'),
    "never hijack shared links");
  assert.ok(settings.includes("Replay onboarding"));
  assert.ok(settings.includes('router.push("/onboarding")'));
  // Footer (dots/back/next) must never sit behind the fixed dock:
  // dock is hidden for both the first-launch overlay and replay route.
  assert.ok(layout.includes(
    'const onboardingActive = showOnboarding || pathname === "/onboarding"'),
    "onboarding active covers overlay + replay route");
  assert.ok(layout.includes("{!onboardingActive && <Dock />}"),
    "dock hidden during onboarding");
  assert.strictEqual((layout.match(/<Dock \/>/g) || []).length, 1,
    "no unconditional dock render");
  // Even spacing on every slide (esp. theme/accent + message steps):
  // each step is a gapped column, headings grouped, pickers labelled.
  assert.ok((comp.match(/style=\{s\.slide\}/g) || []).length === 4,
    "all 4 slides use the even-gap column");
  assert.ok(comp.includes("slide: { flexGrow: 1, flexShrink: 0, gap: 20,"));
  assert.ok(comp.includes('flexBasis: "47%"'),
    "theme picker is an even 2x2 grid");
  assert.ok(comp.includes('width: "18%"') && comp.includes("rowGap: 16"),
    "accent swatches evenly spaced 5 per row");
  for (const label of ["Theme", "Accent", "Preview"])
    assert.ok(comp.includes(`>${label}</Text>`), `${label} group label`);
});


// v1.4.0 pure engines: CSV, customs, carbon, drafts, gift-hide, phone.
const v14 = load(path.join(root, "src/lib/v14.ts"));
check("v1.4 csv/customs/carbon/drafts", () => {
  const parcel = { id: "1", trackingId: "ABC12345", courier: "Delhivery",
    item: "Shoes, red", status: "shipped", source: "manual", eta: "",
    timeline: [], amount: "₹1999", codAmount: "₹999", hidePrice: true,
    originCity: "Mumbai", destinationCity: "Hyderabad",
    currentCity: "Pune" };
  const csv = v14.parcelsToCsv([parcel]);
  assert.ok(csv.includes('"Shoes, red"'), "csv quoting");
  assert.ok(!csv.includes("1999") && !csv.includes("999"),
    "gift-hidden prices blank in CSV");
  const parsed = v14.csvToParcels(
    "trackingId,courier,item,status\nXYZ98765,DTDC,\"Book, signed\",shipped\n");
  assert.strictEqual(parsed.length, 1);
  assert.strictEqual(parsed[0].item, "Book, signed");
  const customs = v14.customsEstimate({ valueInr: 10000,
    shippingInr: 1000, dutyPct: 20 });
  assert.ok(customs.landed > customs.cif && customs.igst > 0);
  const carbon = v14.carbonEstimate({ weightKg: 2, distanceKm: 1000,
    mode: "road" });
  assert.ok(Math.abs(carbon.kgCo2e - 0.192) < 0.001);
  assert.ok(v14.delayExplanation(parcel).includes("Pune"));
  assert.ok(v14.complaintDraft(parcel).includes("ABC12345"));
  assert.ok(v14.slotDraft(parcel, "tomorrow").includes("not sent"));
  assert.ok(v14.insuranceDraft(parcel, "damaged", 1999)
    .includes("not filed"));
  assert.strictEqual(v14.normalizePhone("98765 43210"), "919876543210");
  assert.ok(v14.agentWhatsAppUrl(parcel, "9876543210")
    .startsWith("https://wa.me/919876543210"));
  assert.ok(v14.labelPayload({ name: "A", address: "Road",
    city: "Hyderabad", pincode: "500001" }).includes("DACOVO LABEL"));
  assert.strictEqual(v14.nextSubscriptionDate("2026-01-01", 30,
    new Date("2026-03-01T00:00:00Z")), "2026-03-02");
});

check("v1.4 all 25 organized, home unchanged, honest limits", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const home = read("src/app/index.tsx");
  const more = read("src/app/more.tsx");
  const parcelTools = read("src/components/V14ParcelTools.tsx");
  const account = read("src/app/account.tsx");
  const drawer = read("src/components/AppDrawer.tsx");
  const gmail = read("src/app/gmail.tsx");
  const main = read("backend/app/main.py");
  const v14py = read("backend/app/v14.py");
  const appJson = JSON.parse(read("app.json"));
  assert.ok(!home.includes("More tools") && !home.includes("V14ParcelTools"),
    "home stays clean");
  assert.ok(account.includes('router.navigate("/more")'));
  assert.ok(drawer.includes('href: "/more"'));
  assert.ok(more.includes("Search tools") && more.includes("CATALOG"));
  assert.ok(more.includes("EmptyState") && more.includes("FloatingNotice"));
  for (const text of ["Cloud, Gmail, push & offline", "CSV import & export",
      "Expense & warranty vault", "Refund tracker", "Subscriptions",
      "Seller dashboard & API keys", "Referral", "Team roles",
      "Locker preference", "Customs & carbon",
      "Live Activity, shortcuts & watch"]) {
    assert.ok(more.includes(text), `more missing ${text}`);
  }
  for (const text of ["Delivery agent", "Drop points & lockers",
      "Proof of delivery", "Delay help & drafts",
      "Refund, customs & carbon", "Address label QR",
      "Gift mode & locker preference", "Live Activity / watch"]) {
    assert.ok(parcelTools.includes(text), `parcel tool missing ${text}`);
  }
  assert.ok(parcelTools.includes("Accordion"), "progressive disclosure");
  assert.ok(gmail.includes("setGmailAutoImport"));
  assert.ok(gmail.includes("loadQueuedReview"));
  assert.ok(gmail.includes("never auto-adds") || gmail.includes("never auto-added")
    || gmail.includes("queues orders for your review"));
  for (const route of ["/api/gmail/auto-import", "/api/gmail/review-queue",
      "/api/cron/gmail-auto-import", "/api/push/register",
      "/api/cloud/sync/{kind}", "/api/seller/api-keys",
      "/api/seller/shipments", "/api/referral", "/api/teams"]) {
    assert.ok(main.includes(route), `backend route ${route}`);
  }
  assert.ok(v14py.includes("only its HMAC hash is stored")
    || v14py.includes("only its HMAC"));
  assert.ok(read("backend/vercel.json").includes("0 3 * * *"));
  assert.ok(read("public/sw.js").includes('addEventListener("push"'));
  assert.ok(read("plugins/withShortcuts.js").includes("shortcuts.xml"));
  assert.ok(read("ios/Trackly/DacovoLiveActivity.swift")
    .includes("Activity.request"));
  assert.ok(read("watchos/DacovoWatchApp.swift").includes("DacovoWatchView"));
  assert.strictEqual(appJson.expo.version, "1.4.0");
  assert.strictEqual(appJson.expo.android.versionCode, 5);
  assert.strictEqual(appJson.expo.ios.buildNumber, "5");
});

check("account/drawer compact spacing + aligned icons", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const ui = read("src/components/ui.tsx");
  const drawer = read("src/components/AppDrawer.tsx");
  // Stacked sections in one FadeIn get a 16pt gap, never touch.
  assert.ok(ui.includes("{ gap: SPACING.lg }, style"), "FadeIn section gap");
  assert.ok(ui.includes("paddingTop: SPACING.lg"), "page top padding");
  assert.ok(ui.includes("minHeight: 48"), "compact buttons/inputs");
  assert.ok(!ui.includes("minHeight: 52"), "no oversized shared buttons");
  // Drawer: fixed icon/chevron slots centre icons vs title+subtitle.
  assert.ok(drawer.includes("iconSlot: { width: 28"), "fixed icon slot");
  assert.ok(drawer.includes("chevSlot: { width: 20"), "fixed chevron slot");
  assert.ok(drawer.includes("minHeight: 48, paddingVertical: 7"), "compact rows");
  assert.ok(!read("src/app/account.tsx").includes("DacovoLogo"),
    "no big cube logo on Account");
  assert.ok(drawer.includes("key={`${item.label}-${item.href}`}"),
    "unique drawer keys (Account + About share /account)");
});


check("native safety: web globals guarded by Platform.OS", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const drawer = read("src/components/AppDrawer.tsx");
  // Hermes defines window without addEventListener; typeof alone crashed Expo.
  assert.ok(drawer.includes('Platform.OS !== "web"')
    && drawer.includes('typeof window.addEventListener !== "function"'),
    "drawer Escape listener web-only");
  const scan = read("src/app/scan.tsx");
  assert.ok(scan.includes('typeof navigator === "undefined"')
    && scan.includes('typeof document.createElement !== "function"'),
    "scan web camera/document guarded");
  assert.ok(read("src/lib/v14.ts").includes('typeof Notification === "undefined"'),
    "web push guarded");
  assert.ok(read("src/lib/alert.ts").includes('typeof window.alert !== "function"'),
    "alert fallback guarded");
  // Every src file touching DOM globals must gate on Platform.OS web
  // (+html.tsx is the web-only document shell).
  const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true })
    .flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`)
      : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []);
  for (const f of walk("src")) {
    if (f.endsWith("+html.tsx")) continue;
    const src = read(f);
    if (/\b(window|document|navigator|localStorage|sessionStorage)\s*[.\[]/.test(src)) {
      assert.ok(src.includes('Platform.OS'), `${f} uses DOM global without Platform guard`);
    }
  }
});

check("courier logo: true SVG, icon + favicon wired", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  for (const f of ["assets/dacovo-logo.svg", "assets/dacovo-mark.svg",
      "assets/icon.svg", "public/favicon.svg"]) {
    const svg = read(f);
    assert.ok(svg.includes("<path") || svg.includes("<rect"), `${f} vector shapes`);
    assert.ok(!/<image|base64/.test(svg), `${f} no embedded raster`);
  }
  assert.ok(read("assets/dacovo-logo.svg").includes('fill-rule="evenodd"'),
    "full logo traced paths with counters");
  const logo = read("src/components/Logo.tsx");
  assert.ok(logo.includes("DacovoMark") && !logo.includes("Polygon"),
    "in-app courier mark, no cyan cube");
  assert.ok(read("app.json").includes('"favicon": "./assets/icon.png"'),
    "app.json web favicon (Expo needs raster; svg via html/manifest)");
  assert.ok(read("public/manifest.json").includes("/favicon.svg"),
    "manifest svg icon");
  assert.ok(read("src/app/+html.tsx").includes('rel="icon" type="image/svg+xml"'),
    "html svg favicon");
  assert.ok(read("scripts/generate_assets.js").includes("courier"),
    "asset generator draws courier logo");
});

check("safe storage: AsyncStorage failures fall back to memory", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const storage = read("src/lib/storage.ts");
  // iOS Expo Go SQLite errors (unable to open database / disk I/O)
  // must not break rendering or saving for the session.
  assert.ok(storage.includes("withRetry"), "failed ops retried once");
  assert.ok(storage.includes("DEGRADED_COOLDOWN_MS"), "degraded cooldown");
  assert.ok(storage.includes("const memory = new Map"), "in-memory mirror");
  assert.ok(storage.includes("const pending = new Map"),
    "session writes queued for flush on recovery");
  assert.ok(storage.includes("pending.delete(key)"), "flush clears queue");
  // Only the wrapper may import the raw package; everything else
  // goes through it so no call site can crash on a broken database.
  const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true })
    .flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`)
      : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []);
  for (const f of walk("src")) {
    if (f === "src/lib/storage.ts") continue;
    assert.ok(!read(f).includes("@react-native-async-storage/async-storage"),
      `${f} must use safe storage wrapper, not raw AsyncStorage`);
  }
});

check("header: no iOS glass pill, hot-red back chevron", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const layout = read("src/app/_layout.tsx");
  // iOS 26 liquid-glass shared background hidden behind both the
  // back chevron and the hamburger; headerLeft kept for Android/web.
  assert.strictEqual(
    (layout.match(/hidesSharedBackground: true/g) || []).length, 2,
    "back + hamburger hide iOS shared background");
  assert.ok(layout.includes("unstable_headerLeftItems"), "iOS header items");
  assert.ok(layout.includes("headerLeft: () => <BackButton />")
    && layout.includes("headerLeft: () => <HamburgerButton />"),
    "Android/web headerLeft kept");
  const back = read("src/components/BackButton.tsx");
  assert.ok(back.includes('BACK_RED = "#FF2E2E"'), "hot red chevron");
  assert.ok(back.includes('backgroundColor: "transparent"')
    && back.includes("borderWidth: 0") && back.includes("shadowOpacity: 0"),
    "back container invisible");
  assert.ok(read("src/components/AppDrawer.tsx")
    .includes('backgroundColor: "transparent"'), "hamburger invisible");
  for (const f of ["src/app/parcel/[id].tsx", "src/components/Onboarding.tsx"]) {
    assert.ok(read(f).includes("color={BACK_RED}"), `${f} hot-red back`);
  }
});

console.log(`\n${passed} smoke tests passed`);
