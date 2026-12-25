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
      removeItem: async () => {} },
  },
  "react-native": { Platform: { OS: "web" } },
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
  assert.ok(dock.includes("DOCK_CLEARANCE = 128"));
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
  assert.ok(account.includes("Copy recovery codes"));
  assert.ok(!settings.includes("Link coming soon"));
  assert.ok(!drawer.includes("Link coming soon"));
  assert.ok(scan.includes("enableTorch"));
  assert.ok(scan.includes("onSubmitEditing={() => accept(manual)}"));
  assert.ok(add.includes("Open tracked parcel"));
});

console.log(`\n${passed} smoke tests passed`);
