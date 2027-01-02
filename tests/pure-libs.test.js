/* Unit tests for the pure src/lib helpers (no jest): transpile the
 * TypeScript with the project's own typescript devDependency and run
 * under Node's built-in test runner. Run: npm test */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const cache = new Map();
// parcels.ts imports AsyncStorage (via storage.ts) at module level;
// its pure helpers under test never touch it.
const stubs = {
  // features.ts reads Platform.OS for share links / OTP warning;
  // "ios" exercises the native (non-web) encoding path.
  "react-native": { Platform: { OS: "ios" } },
  "@react-native-async-storage/async-storage": {
    __esModule: true,
    default: { getItem: async () => null, setItem: async () => {},
      removeItem: async () => {}, multiRemove: async () => {},
      getAllKeys: async () => [] },
  },
};

function load(file) {
  const abs = path.resolve(file);
  if (cache.has(abs)) return cache.get(abs).exports;
  const js = ts.transpileModule(fs.readFileSync(abs, "utf8"), {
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

const { extractTrackingId } = load(path.join(root, "src/lib/scanId.ts"));
const { suggestCouriers, confidenceLabel } =
  load(path.join(root, "src/lib/courierSuggest.ts"));
const { parcelFingerprint, isQuietHours, notificationText } =
  load(path.join(root, "src/lib/changeDetect.ts"));
const { estimateShipping } = load(path.join(root, "src/lib/shipping.ts"));
const { CITIES, findCity, suggestCities, searchCities, distanceKm,
  etaDaysEstimate } = load(path.join(root, "src/lib/cities.ts"));
const { parseEtaDate, etaFor, displayItem, normalizeTrackingId } =
  load(path.join(root, "src/lib/parcels.ts"));
const { parseImportText, sharePayload, parseSharePayload } =
  load(path.join(root, "src/lib/features.ts"));

test("scan: labelled and bare IDs are extracted, upper-cased", () => {
  assert.equal(extractTrackingId("AWB: 1234567890"), "1234567890");
  assert.equal(extractTrackingId("tracking id is abc-123456"), "ABC-123456");
  assert.equal(extractTrackingId("FMPC12345678"), "FMPC12345678");
});

test("scan: tracking URL query and path IDs are extracted", () => {
  assert.equal(
    extractTrackingId("https://x.in/t?awb=abc123456&src=qr"), "ABC123456");
  assert.equal(
    extractTrackingId(
      "https://www.delhivery.com/track-v2/package/1234567890123"),
    "1234567890123");
});

test("scan: plain words and ID-less URLs yield no tracking ID", () => {
  // A website QR or a sentence must not invent an ID ("EXAMPLE",
  // "DELIVERY") that then gets added as a parcel.
  assert.equal(extractTrackingId("out for delivery today"), "");
  assert.equal(extractTrackingId("https://example.com/track"), "");
  assert.equal(extractTrackingId("https://example.com/"), "");
  assert.equal(extractTrackingId("tracking: delivery"), "");
  assert.equal(extractTrackingId(""), "");
  assert.equal(extractTrackingId("1234"), "");
});

test("scan: URL query words without a digit are not tracking IDs", () => {
  // The digit rule applied to labelled/path IDs but not query values,
  // so ?awb=DELIVERY and ?q=hello were invented into parcels.
  assert.equal(extractTrackingId("https://x.in/t?awb=DELIVERY"), "");
  assert.equal(extractTrackingId("https://x.in/t?q=hello"), "");
  assert.equal(extractTrackingId("https://x.in/t?id=abcdef"), "");
});

test("scan: trailing hyphens and sentence punctuation are stripped", () => {
  assert.equal(extractTrackingId("AWB: ABC123456-"), "ABC123456");
  assert.equal(extractTrackingId("ABC123456-"), "ABC123456");
  assert.equal(
    extractTrackingId("https://x.in/t?awb=ABC123456-"), "ABC123456");
  assert.equal(
    extractTrackingId("https://x.in/track/1234567890."), "1234567890");
  assert.equal(
    extractTrackingId("Track at https://x.in/track/ABC123456."),
    "ABC123456");
});

test("scan: a colon prefix or over-long token does not invent an ID", () => {
  // "Note: ..." used to parse as a URL with scheme "note:" and the
  // real ID was lost; a >50-char token was truncated into a wrong ID.
  assert.equal(extractTrackingId("Note: ABC123456"), "ABC123456");
  const overLong = "A".repeat(10) + "1234567890".repeat(6);
  assert.equal(extractTrackingId(overLong), "");
  assert.equal(extractTrackingId(`AWB: ${overLong}`), "");
});

test("scan: dotted/underscored IDs are extracted whole, not truncated", () => {
  // Copied IDs carry separators ("SF.12345678"): extraction used to
  // return only the numeric tail ("12345678"), a different parcel,
  // while courier suggestion already treated dots as separators.
  assert.equal(extractTrackingId("SF.12345678"), "SF12345678");
  assert.equal(extractTrackingId("sf_12345678"), "SF12345678");
  assert.equal(extractTrackingId("AWB: ABC.123456"), "ABC123456");
  assert.equal(extractTrackingId("AWB: ABC_123456"), "ABC123456");
  assert.equal(
    extractTrackingId("https://x.in/t?awb=SF.12345678"), "SF12345678");
  assert.equal(
    extractTrackingId("https://x.in/t?awb=ABC%20123456"), "ABC123456");
  // A dotted date in the same message is not an ID.
  assert.equal(extractTrackingId("Expected on 02.01.2027"), "");
});

test("courier suggestion: known formats rank strongest first", () => {
  assert.equal(suggestCouriers("TBA1234567890")[0].courier, "Amazon");
  assert.equal(suggestCouriers("EE123456789IN")[0].courier, "India Post");
  assert.equal(suggestCouriers("FMPC12345678")[0].courier, "Ekart");
  const numeric = suggestCouriers("1234567890123");
  assert.deepEqual(numeric.map((s) => s.courier),
    ["Delhivery", "Xpressbees"]);
  assert.ok(numeric[0].confidence > numeric[1].confidence);
});

test("courier suggestion: input is normalised, junk yields nothing", () => {
  assert.equal(suggestCouriers("  sf-12345678 ")[0].courier, "Shadowfax");
  assert.deepEqual(suggestCouriers("XYZ"), []);
  assert.deepEqual(suggestCouriers(""), []);
  assert.equal(confidenceLabel(98), "Strong match");
  assert.equal(confidenceLabel(70), "Likely");
  assert.equal(confidenceLabel(55), "Possible");
});

test("fingerprint: stable for same scan, changes with status/city", () => {
  const base = { status: "shipped", currentCity: "Pune",
    liveEvents: [{ status: "In transit", detail: "Hub scan" }] };
  assert.equal(parcelFingerprint(base, "Tomorrow"),
    parcelFingerprint({ ...base, currentCity: " pune " }, "tomorrow"));
  assert.notEqual(parcelFingerprint(base, "Tomorrow"),
    parcelFingerprint({ ...base, status: "delivered" }, "Tomorrow"));
  assert.notEqual(parcelFingerprint(base, "Tomorrow"),
    parcelFingerprint({ ...base, currentCity: "Mumbai" }, "Tomorrow"));
});

test("quiet hours: 22:00-06:59", () => {
  const at = (h) => isQuietHours(new Date(2026, 0, 1, h));
  assert.deepEqual([6, 7, 21, 22].map(at), [true, false, false, true]);
});

test("notification text never leaks tracking ID in either mode", () => {
  const p = { item: "Shoes", courier: "DTDC", status: "shipped",
    currentCity: "Pune", trackingId: "SECRET123456",
    liveEvents: [{ status: "In transit", detail: "Hub" }] };
  for (const hide of [true, false]) {
    const { title, body } = notificationText(p, hide, "Tomorrow", "Shipped");
    assert.ok(!`${title} ${body}`.includes("SECRET123456"));
    assert.ok(body.includes("Pune"));
  }
});

const route = { origin: "Hyderabad", destination: "Chennai",
  weightKg: 1, parcelType: "standard", cod: false };

test("shipping estimate: sorted, one cheapest, prices are ranges", () => {
  const est = estimateShipping(route);
  assert.equal(est.source, "estimate");
  assert.equal(est.chargeableWeightKg, 1);
  assert.equal(est.results.filter((r) => r.cheapest).length, 1);
  assert.equal(est.results.filter((r) => r.fastest).length, 1);
  const lows = est.results.map((r) => r.priceLow);
  assert.deepEqual(lows, [...lows].sort((a, b) => a - b));
  for (const r of est.results) assert.ok(r.priceHigh > r.priceLow);
});

test("shipping estimate: volumetric weight and COD raise the price", () => {
  const bulky = estimateShipping({ ...route,
    lengthCm: 50, widthCm: 40, heightCm: 30 });
  assert.equal(bulky.volumetricWeightKg, 12);
  assert.equal(bulky.chargeableWeightKg, 12);
  const cod = estimateShipping({ ...route, cod: true });
  assert.ok(cod.results[0].priceLow >=
    estimateShipping(route).results[0].priceLow);
});

test("shipping estimate: invalid weight/dimensions throw, no NaN prices", () => {
  for (const weightKg of [NaN, 0, -5, Infinity]) {
    assert.throws(() => estimateShipping({ ...route, weightKg }),
      /weight/i);
  }
  assert.throws(() => estimateShipping({ ...route, lengthCm: 10 }),
    /dimension/i);
  assert.throws(() => estimateShipping({ ...route,
    lengthCm: 10, widthCm: -1, heightCm: 5 }), /dimension/i);
  assert.throws(() => estimateShipping({ ...route, origin: "Nowhereville" }),
    /valid pincode or city/i);
});

test("cities: findCity resolves aliases and facility strings", () => {
  assert.equal(findCity("Vizag").name, "Visakhapatnam");
  assert.equal(findCity("New Delhi").name, "Delhi");
  assert.equal(findCity("Mumbai_Nerul_C (Maharashtra)").name, "Mumbai");
  assert.equal(findCity("Out for delivery in Pune").name, "Pune");
  assert.equal(findCity("Nowhereville"), undefined);
  assert.equal(findCity(""), undefined);
  assert.equal(findCity(null), undefined);
});

test("cities: suggestions rank alias, pincode prefix and typos", () => {
  const bang = suggestCities("bang")[0];
  assert.equal(bang.city.name, "Bengaluru");
  assert.equal(bang.alias, "bangalore");
  assert.equal(suggestCities("560")[0].city.name, "Bengaluru");
  assert.equal(suggestCities("hyderbad")[0].city.name, "Hyderabad");
  assert.equal(suggestCities("pune")[0].city.name, "Pune");
  assert.deepEqual(suggestCities(""), []);
  assert.deepEqual(searchCities("").map((c) => c.name),
    ["Delhi", "Mumbai", "Bengaluru", "Chennai", "Hyderabad",
      "Kolkata", "Pune", "Ahmedabad"]);
});

test("cities: a negative or NaN limit never returns the whole table", () => {
  // slice(0, -1) returned 196 of 198 cities.
  assert.deepEqual(suggestCities("a", -1), []);
  assert.deepEqual(suggestCities("pune", 0), []);
  assert.equal(suggestCities("a", 2).length, 2);
  assert.deepEqual(searchCities("", -1), []);
  assert.equal(searchCities("", NaN).length, 8);
});

test("cities: distance and ETA estimates are sane", () => {
  const hyd = findCity("Hyderabad"), chennai = findCity("Chennai");
  assert.equal(distanceKm(hyd, hyd), 0);
  assert.equal(distanceKm(hyd, chennai), 515);
  assert.equal(distanceKm(chennai, hyd), 515);
  assert.equal(etaDaysEstimate(hyd, chennai), 2);
  assert.equal(etaDaysEstimate(hyd, hyd), 1);
  assert.equal(etaDaysEstimate(undefined, chennai), null);
  const antipodal = distanceKm(
    { name: "a", state: "", lat: 0, lng: 0 },
    { name: "b", state: "", lat: 0, lng: 180 });
  assert.ok(Number.isFinite(antipodal) && antipodal > 19000);
});

test("cities: table has unique names/pincodes and India coordinates", () => {
  // Guards the hand-maintained 198-city table against duplicate or
  // mistyped rows silently breaking lookup and distance maths.
  assert.equal(new Set(CITIES.map((c) => c.name)).size, CITIES.length);
  assert.equal(new Set(CITIES.map((c) => c.pin)).size, CITIES.length);
  for (const c of CITIES) {
    assert.match(c.pin, /^[1-9]\d{5}$/, c.name);
    assert.ok(c.lat >= 6 && c.lat <= 38, `${c.name} lat`);
    assert.ok(c.lng >= 68 && c.lng <= 98, `${c.name} lng`);
    assert.ok(c.state.trim(), `${c.name} state`);
  }
});

test("eta: valid dates parse in every supported format", () => {
  const now = new Date(2026, 11, 30); // 30 Dec 2026
  const ymd = (d) => [d.getFullYear(), d.getMonth(), d.getDate()];
  assert.deepEqual(ymd(parseEtaDate("2 Jan 2027", now)), [2027, 0, 2]);
  assert.deepEqual(ymd(parseEtaDate("Jan 2, 2027", now)), [2027, 0, 2]);
  assert.deepEqual(ymd(parseEtaDate("2027-01-02", now)), [2027, 0, 2]);
  assert.deepEqual(ymd(parseEtaDate("02/01/2027", now)), [2027, 0, 2]);
  assert.deepEqual(ymd(parseEtaDate("tomorrow", now)), [2026, 11, 31]);
  // No year: a long-past month means next year.
  assert.deepEqual(ymd(parseEtaDate("1 Jan", now)), [2027, 0, 1]);
  assert.deepEqual(ymd(parseEtaDate("29 Feb 2028", now)), [2028, 1, 29]);
  assert.equal(parseEtaDate("", now), null);
  assert.equal(parseEtaDate(null, now), null);
  assert.equal(parseEtaDate("whenever", now), null);
});

test("eta: impossible calendar dates are rejected, not rolled over", () => {
  // Date() silently turned these into different days ("31 Feb" ->
  // 3 Mar, "99/99/2026" -> Jun 2034) and a confidently wrong ETA.
  const now = new Date(2026, 11, 30);
  for (const bad of ["31 Feb 2026", "29 Feb 2026", "31 Apr 2026",
      "2026-02-31", "2026-13-01", "32/01/2026", "99/99/2026",
      "0 Dec 2026", "31/04"]) {
    assert.equal(parseEtaDate(bad, now), null, bad);
  }
  // etaFor falls back to its status estimate instead of a fake date.
  const p = { status: "shipped", eta: "31 Feb 2026" };
  assert.equal(etaFor(p, now), "Arriving in 3-5 days");
});

test("eta: courier-email phrasings and comma dates parse", () => {
  const now = new Date(2026, 11, 30);
  const ymd = (d) => [d.getFullYear(), d.getMonth(), d.getDate()];
  for (const text of ["Expected delivery: 2 Jan 2027",
      "Delivery expected by 2 Jan 2027", "ETA: 2 Jan 2027",
      "Estimated delivery on 2 Jan 2027", "2nd January, 2027",
      "Jan 2, 2027,", "2027/01/02"]) {
    assert.deepEqual(ymd(parseEtaDate(text, now)), [2027, 0, 2], text);
  }
  // The looser prefixes must not resurrect impossible dates.
  assert.equal(parseEtaDate("Expected delivery: 31 Feb 2026", now), null);
  assert.equal(parseEtaDate("2027/02/31", now), null);
});

test("display item: placeholders fall back, 'Other' is not a courier", () => {
  assert.equal(displayItem("Shoes", "Amazon", "DTDC"), "Shoes");
  assert.equal(displayItem("Parcel from email", "Amazon", "DTDC"),
    "Amazon order");
  assert.equal(displayItem(null, null, "DTDC"), "DTDC parcel");
  assert.equal(displayItem(null, null, " Other "), "Parcel");
  assert.equal(displayItem(null, null, "other"), "Parcel");
  assert.equal(displayItem(null, null, null), "Parcel");
});

test("shipping estimate: backend limits are mirrored on-device", () => {
  // The API caps weight at 100 kg and dimensions at 300 cm and
  // rejects unknown parcel types; the local fallback used to accept
  // all three and emit NaN/Infinity prices for the last two.
  assert.throws(() => estimateShipping({ ...route, weightKg: 101 }),
    /weight/i);
  assert.throws(() => estimateShipping({ ...route, weightKg: 1e308 }),
    /weight/i);
  assert.throws(() => estimateShipping({ ...route,
    lengthCm: 301, widthCm: 10, heightCm: 10 }), /dimension/i);
  assert.throws(() => estimateShipping({ ...route, parcelType: "heavy" }),
    /parcel type/i);
  assert.throws(() => estimateShipping({ ...route, origin: null }),
    /valid pincode or city/i);
  // Boundary values still estimate, with finite prices throughout.
  for (const input of [{ ...route, weightKg: 100 },
      { ...route, lengthCm: 300, widthCm: 300, heightCm: 300 }]) {
    const est = estimateShipping(input);
    assert.ok(est.results.every((r) =>
      Number.isFinite(r.priceLow) && Number.isFinite(r.priceHigh)));
  }
});

test("courier suggestion: nullish input and copied separators", () => {
  assert.deepEqual(suggestCouriers(null), []);
  assert.deepEqual(suggestCouriers(undefined), []);
  assert.equal(suggestCouriers("SF.12345678")[0].courier, "Shadowfax");
  assert.equal(suggestCouriers("sf_12345678")[0].courier, "Shadowfax");
  // FMP/FMPC/FMPP are one Ekart rule: exactly one suggestion each.
  for (const id of ["FMP12345678", "FMPC12345678", "FMPP12345678"]) {
    const sug = suggestCouriers(id);
    assert.equal(sug.filter((x) => x.courier === "Ekart").length, 1, id);
    assert.equal(sug[0].confidence, 95, id);
  }
});

test("fingerprint and notification text tolerate blank fields", () => {
  const base = { status: "shipped", currentCity: "Pune" };
  assert.equal(parcelFingerprint(base, null),
    parcelFingerprint(base, ""));
  const blank = { item: "Shoes", courier: "  ", status: "shipped",
    currentCity: "   ", liveEvents: [{ status: "  ", detail: "" }] };
  assert.deepEqual(notificationText(blank, true, "", "Shipped"),
    { title: "Dacovo update", body: "Shoes — Shipped" });
  assert.deepEqual(notificationText(blank, false, "  ", "Shipped"),
    { title: "Shoes — Shipped", body: "" });
  const padded = { ...blank, courier: " DTDC ", currentCity: " Pune " };
  assert.equal(notificationText(padded, false, " Tomorrow ", "Shipped").body,
    "DTDC · Pune · Tomorrow");
});

test("normalize tracking ID: separators do not split one parcel in two", () => {
  // Duplicate, blocked-list and cloud matching all key on this: a
  // manual "SF-12345678" and Gmail's "SF12345678" must collide, or
  // the parcel duplicates and a deleted ID re-imports re-formatted.
  const key = normalizeTrackingId("SF12345678");
  for (const variant of [" sf-12345678 ", "SF.12345678", "sf_1234 5678"]) {
    assert.equal(normalizeTrackingId(variant), key, variant);
  }
  assert.notEqual(normalizeTrackingId("SF12345679"), key);
  assert.equal(normalizeTrackingId(null), "");
  assert.equal(normalizeTrackingId(""), "");
});

test("import: the word after a label is not invented into a tracking ID", () => {
  // No digit rule here (scanId had one): "shipment delivered" queued
  // a DELIVERED parcel, "tracking update" an UPDATE one, and the
  // same for digit-less URL query values.
  const ids = (t) => parseImportText(t).map((c) => c.trackingId);
  assert.deepEqual(ids("Your shipment delivered successfully. Thank you!"), []);
  assert.deepEqual(ids("Tracking update: your parcel is on the way"), []);
  assert.deepEqual(ids("Track here https://x.in/t?awb=DELIVERY"), []);
  assert.deepEqual(ids("Track here https://x.in/t?q=hello"), []);
  // Real labelled/numeric IDs in the same shapes still import.
  assert.deepEqual(ids("AWB: SF12345678 out for delivery"), ["SF12345678"]);
  assert.equal(parseImportText("AWB: SF12345678 out for delivery")[0].courier,
    "Shadowfax");
  assert.deepEqual(ids("Delhivery AWB 1234567890123 shipped"),
    ["1234567890123"]);
});

test("scan: courier URL key/segment variants and hyphen dates", () => {
  // ?awbNo= / ?trackingNumber= keys, hash-routed trackers and an ID
  // that is not the last path segment all returned "" — the QR scan
  // simply failed to add the parcel.
  assert.equal(extractTrackingId("https://x.in/track?awbNo=ABC123456"),
    "ABC123456");
  assert.equal(
    extractTrackingId("https://x.in/track?trackingNumber=ABC123456"),
    "ABC123456");
  assert.equal(extractTrackingId("https://x.in/#/track/ABC123456"),
    "ABC123456");
  assert.equal(extractTrackingId("https://x.in/track/ABC123456/details"),
    "ABC123456");
  // Keyword segments are path words, and a date is not an ID in
  // hyphen/ISO form either (dotted was already rejected).
  assert.equal(extractTrackingId("https://www.delhivery.com/track-v2"), "");
  assert.equal(extractTrackingId("Expected on 02-01-2027"), "");
  assert.equal(extractTrackingId("2027-01-02"), "");
  assert.equal(
    extractTrackingId("https://www.delhivery.com/track-v2/package/1234567890123"),
    "1234567890123");
});

test("share: payload round-trips and parses across web/native formats", () => {
  // Native links are URI-encoded JSON, web links base64url; the
  // parser keyed off this device's platform and rewrote -/_ first,
  // so "ABC-123456" arrived as "ABC+123456" and a web-created link
  // did not open in the app at all.
  const p = { trackingId: "ABC-123456", courier: "DTDC",
    item: "T-shirt_blue", status: "shipped", eta: "", timeline: [],
    originCity: "Pune", destinationCity: "Mumbai", currentCity: "Pune" };
  const round = parseSharePayload(sharePayload(p));
  assert.equal(round.t, "ABC-123456");
  assert.equal(round.i, "T-shirt_blue");
  assert.equal(round.c, "DTDC");
  const webPayload = Buffer.from(JSON.stringify(
    { t: "ABC-123456", c: "DTDC", i: "T-shirt", s: "shipped",
      e: "Arriving tomorrow" }), "utf8").toString("base64url");
  assert.equal(parseSharePayload(webPayload).t, "ABC-123456");
  assert.equal(parseSharePayload("not-a-payload!!"), null);
  assert.equal(parseSharePayload(""), null);
});
