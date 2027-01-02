import AsyncStorage from "./storage";
import { Platform } from "react-native";
import { suggestCouriers } from "./courierSuggest";
import { etaFor, makeTimeline, normalizeTrackingId, Parcel, parseEtaDate } from "./parcels";
import { estimateShipping } from "./shipping";

/** Dacovo v1.3 feature engine: import parsing, scam check, sharing,
 * family, COD, returns, calendar/price, ratings, addresses, languages,
 * Premium state, OTP vault, pincode, pickup, compare, widget snapshot.
 * Everything is on-device unless a function says otherwise; no demo data. */

// ---------- generic persisted store ----------
const cache = new Map<string, unknown>();
export async function loadStore<T>(key: string, fallback: T): Promise<T> {
  if (cache.has(key)) return cache.get(key) as T;
  try {
    const raw = await AsyncStorage.getItem(`dacovo.${key}.v1`);
    const value = raw ? (JSON.parse(raw) as T) : fallback;
    cache.set(key, value);
    return value;
  } catch { return fallback; }
}
export async function saveStore<T>(key: string, value: T): Promise<T> {
  cache.set(key, value);
  await AsyncStorage.setItem(`dacovo.${key}.v1`, JSON.stringify(value)).catch(() => {});
  return value;
}
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// ---------- 1. WhatsApp / SMS import + 15. scam detector ----------
export interface ImportCandidate {
  trackingId: string; courier: string; confidence: number;
  codAmount?: string; amount?: string; otp?: string; store?: string;
  snippet: string; scam: ScamResult;
}
export interface ScamResult { score: number; level: "safe" | "caution" | "danger"; reasons: string[] }

const SCAM_PATTERNS: [RegExp, number, string][] = [
  [/\b(otp|pin|cvv|password)\b[^.]{0,40}\b(share|send|tell|enter)\b/i, 45, "Asks you to share an OTP/PIN — couriers never do this"],
  [/\b(pay|payment|fee|charge|₹|rs\.?)\b[^.]{0,40}\b(link|upi|click|now|immediately|urgent)\b/i, 30, "Urgent payment request with a link"],
  [/https?:\/\/(?!.*\b(delhivery|bluedart|dtdc|ekart|indiapost|amazon|flipkart|shiprocket|xpressbees|shadowfax)\b)[^\s]*\.(xyz|top|click|buzz|icu|live|online)\b/i, 35, "Suspicious short/unknown link domain"],
  [/\b(account|parcel|delivery)\b[^.]{0,30}\b(blocked|suspended|held|customs|seized)\b/i, 25, "Threatens your parcel/account is blocked or held"],
  [/\b(won|prize|lottery|gift card|free iphone|cashback claim)\b/i, 30, "Prize/lottery lure"],
  [/\b(anydesk|teamviewer|screen share|install this app|apk)\b/i, 45, "Asks to install an app / share your screen"],
  [/\b(kyc|aadhaar|pan card)\b[^.]{0,40}\b(update|verify|link)\b/i, 25, "KYC/Aadhaar update lure"],
  [/\b(urgent|immediately|within \d+ (min|hour)|last chance|act now)\b/i, 12, "Pressure / urgency wording"],
];
export function scamCheck(text: string): ScamResult {
  const reasons: string[] = [];
  let score = 0;
  for (const [re, pts, why] of SCAM_PATTERNS) {
    if (re.test(text)) { score += pts; reasons.push(why); }
  }
  score = Math.min(100, score);
  return { score, level: score >= 50 ? "danger" : score >= 20 ? "caution" : "safe",
    reasons: reasons.length ? reasons : ["No common delivery-scam patterns found. Still verify the sender."] };
}

const STORE_RE = /\b(amazon|flipkart|myntra|meesho|ajio|nykaa|snapdeal|tatacliq|jiomart|bigbasket|blinkit|zepto|swiggy|zomato)\b/i;
export function parseImportText(raw: string): ImportCandidate[] {
  const text = (raw ?? "").slice(0, 20000);
  if (!text.trim()) return [];
  const scam = scamCheck(text);
  const cod = text.match(/(?:cod|cash on delivery|pay(?:able)?(?: at delivery)?|collect)[^₹\d]{0,24}(?:₹|rs\.?|inr)?\s*([\d,]{2,7}(?:\.\d{1,2})?)/i);
  const amt = text.match(/(?:amount|total|price)[^₹\d]{0,16}(?:₹|rs\.?|inr)\s*([\d,]{2,7}(?:\.\d{1,2})?)/i);
  const otp = text.match(/\b(?:otp|delivery code|code)\D{0,12}(\d{4,8})\b/i)?.[1];
  const storeRaw = text.match(STORE_RE)?.[1];
  const store = storeRaw ? storeRaw[0].toUpperCase() + storeRaw.slice(1).toLowerCase() : undefined;
  const ids = new Set<string>();
  const labelled = text.matchAll(/(?:tracking(?:\s*(?:id|no\.?|number))?|awb|waybill|consignment|shipment(?:\s*id)?|lr\s*no\.?)\W{0,12}([A-Za-z0-9][A-Za-z0-9-]{4,49})/gi);
  // Every supported courier's ID contains a digit (same rule as
  // scanId): without it the word after the label is invented into a
  // parcel — "shipment delivered" imported DELIVERED, "tracking
  // update" imported UPDATE, "?awb=DELIVERY" / "?q=hello" likewise.
  for (const m of labelled) {
    if (/\d/.test(m[1])) ids.add(normalizeTrackingId(m[1]));
  }
  for (const m of text.matchAll(/https?:\/\/[^\s]+/gi)) {
    try {
      const u = new URL(m[0]);
      for (const k of ["trackingId", "tracking_id", "awb", "id", "q"]) {
        const v = u.searchParams.get(k);
        if (v && /^[A-Za-z0-9][A-Za-z0-9-]{4,49}$/.test(v) && /\d/.test(v)) {
          ids.add(normalizeTrackingId(v));
        }
      }
      const seg = u.pathname.split("/").filter(Boolean).pop() ?? "";
      if (/^[A-Za-z0-9][A-Za-z0-9-]{4,49}$/.test(seg) && /\d/.test(seg)) ids.add(normalizeTrackingId(seg));
    } catch { /* ignore */ }
  }
  if (!ids.size) {
    for (const tok of text.toUpperCase().match(/[A-Z0-9][A-Z0-9-]{7,29}/g) ?? []) {
      if (/\d/.test(tok) && /[A-Z]/.test(tok) || /^\d{10,16}$/.test(tok)) ids.add(tok);
    }
  }
  // Never treat OTPs / phone numbers / amounts as tracking IDs.
  for (const id of [...ids]) {
    if (id === otp || /^[6-9]\d{9}$/.test(id) || /^\d{4,8}$/.test(id)) ids.delete(id);
  }
  return [...ids].slice(0, 10).map((trackingId) => {
    const sug = suggestCouriers(trackingId)[0];
    const named = ["Delhivery", "Blue Dart", "DTDC", "Ekart", "India Post",
      "Amazon", "Flipkart", "Shiprocket", "Xpressbees", "Shadowfax"]
      .find((c) => new RegExp(c.replace(" ", "\\s*"), "i").test(text));
    return { trackingId, courier: named ?? sug?.courier ?? "Other",
      confidence: named ? 90 : sug?.confidence ?? 40,
      codAmount: cod ? `₹${cod[1]}` : undefined,
      amount: amt ? `₹${amt[1]}` : undefined, otp, store,
      snippet: text.trim().replace(/\s+/g, " ").slice(0, 140), scam };
  });
}
export function candidateToParcel(c: ImportCandidate, source: Parcel["source"] = "manual"): Parcel {
  const p: Parcel = { id: uid(), trackingId: c.trackingId, courier: c.courier,
    item: c.store ? `${c.store} order` : `${c.courier} parcel`,
    status: "shipped", source, eta: "", timeline: makeTimeline("shipped"),
    store: c.store, codAmount: c.codAmount, amount: c.amount };
  p.eta = etaFor(p);
  return p;
}

// ---------- 2. Share link (self-contained, no server copy) ----------
// Allowlist only: tracking ID, courier, item, status, ETA, cities.
// OTP, COD/amount, address, phone, order ID and email are NEVER included.
export const SHARE_LINK_WARNING =
  "Anyone with this link can see the tracking ID, item, status and cities in it. OTP, COD amount and address are not included. Share only with people you trust.";
export interface SharedParcel { t: string; c: string; i: string; s: string; e: string; from?: string; to?: string; now?: string }
const b64 = (s: string) => Platform.OS === "web" && typeof btoa !== "undefined"
  ? btoa(unescape(encodeURIComponent(s))) : encodeURIComponent(s);
// Decode by payload shape, not by this device's platform: a link
// created on native is URI-encoded JSON, one created on web is
// base64url, and either must open on the other. The old parser
// rewrote -/_ to +// before decoding, corrupting native payloads
// (tracking ID "ABC-123456" arrived as "ABC+123456", item
// "T-shirt_blue" as "T+shirt/blue"), and web payloads did not
// parse on native at all.
const unb64 = (s: string) => { try {
  if (s.includes("%")) return decodeURIComponent(s);
  const std = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = std + "=".repeat((4 - std.length % 4) % 4);
  return decodeURIComponent(escape(atob(padded)));
} catch { return ""; } };
export function sharePayload(p: Parcel): string {
  const data: SharedParcel = { t: p.trackingId, c: p.courier, i: p.item,
    s: p.status, e: etaFor(p), from: p.originCity, to: p.destinationCity, now: p.currentCity };
  return b64(JSON.stringify(data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function parseSharePayload(raw: string): SharedParcel | null {
  try {
    const obj = JSON.parse(unb64((raw ?? "").trim()));
    return obj && typeof obj.t === "string" ? obj as SharedParcel : null;
  } catch { return null; }
}
export function shareLink(p: Parcel): string {
  const base = Platform.OS === "web" && typeof window !== "undefined"
      && window.location?.origin
    ? window.location.origin : "https://trackly-pwa.vercel.app";
  return `${base}/share?d=${sharePayload(p)}`;
}

// ---------- stores: family / addresses / ratings / premium / language ----------
export interface FamilyMember { id: string; name: string; relation: string }
export interface Address { id: string; label: string; name: string; phone: string; line: string; city: string; pincode: string }
export interface Rating { courier: string; stars: number; note: string; at: string; trackingId: string }
export interface PickupRequest { id: string; from: string; to: string; weightKg: number; courier: string; estimate: string; at: string; status: "draft" }
export interface PriceWatch { id: string; item: string; current: number; target: number; at: string }

export const loadFamily = () => loadStore<FamilyMember[]>("family", []);
export const saveFamily = (v: FamilyMember[]) => saveStore("family", v);
export const loadAddresses = () => loadStore<Address[]>("addresses", []);
export const saveAddresses = (v: Address[]) => saveStore("addresses", v);
export const loadRatings = () => loadStore<Rating[]>("ratings", []);
export const saveRatings = (v: Rating[]) => saveStore("ratings", v);
export const loadPickups = () => loadStore<PickupRequest[]>("pickups", []);
export const savePickups = (v: PickupRequest[]) => saveStore("pickups", v);
export const loadPriceWatch = () => loadStore<PriceWatch[]>("priceWatch", []);
export const savePriceWatch = (v: PriceWatch[]) => saveStore("priceWatch", v);

export interface PremiumState { plan: "free" | "premium"; since?: string; trialEnds?: string }
export const loadPremium = () => loadStore<PremiumState>("premium", { plan: "free" });
export const savePremium = (v: PremiumState) => saveStore("premium", v);
export function premiumActive(p: PremiumState): boolean {
  return p.plan === "premium" || (!!p.trialEnds && new Date(p.trialEnds) > new Date());
}

// ---------- 9. Languages ----------
export type Lang = "en" | "hi" | "te" | "ta";
export const LANG_LABEL: Record<Lang, string> = { en: "English", hi: "हिन्दी", te: "తెలుగు", ta: "தமிழ்" };
const STRINGS: Record<string, Record<Lang, string>> = {
  home: { en: "Home", hi: "होम", te: "హోమ్", ta: "முகப்பு" },
  addParcel: { en: "Add parcel", hi: "पार्सल जोड़ें", te: "పార్శిల్ జోడించండి", ta: "பார்சல் சேர்" },
  import: { en: "Import", hi: "आयात", te: "దిగుమతి", ta: "இறக்குமதி" },
  tools: { en: "Tools", hi: "टूल्स", te: "టూల్స్", ta: "கருவிகள்" },
  account: { en: "Account", hi: "खाता", te: "ఖాతా", ta: "கணக்கு" },
  settings: { en: "Settings", hi: "सेटिंग्स", te: "సెట్టింగ్‌లు", ta: "அமைப்புகள்" },
  outForDelivery: { en: "Out for delivery", hi: "डिलीवरी के लिए निकला", te: "డెలివరీకి బయలుదేరింది", ta: "டெலிவரிக்கு புறப்பட்டது" },
  delivered: { en: "Delivered", hi: "डिलीवर हो गया", te: "డెలివరీ అయింది", ta: "டெலிவரி ஆனது" },
  shipped: { en: "Shipped", hi: "भेजा गया", te: "పంపబడింది", ta: "அனுப்பப்பட்டது" },
  keepReady: { en: "Keep ready", hi: "तैयार रखें", te: "సిద్ధంగా ఉంచండి", ta: "தயாராக வைக்கவும்" },
  everyParcel: { en: "Every parcel, tracked.", hi: "हर पार्सल, ट्रैक किया गया।", te: "ప్రతి పార్శిల్, ట్రాక్ చేయబడింది.", ta: "ஒவ்வொரு பார்சலும், கண்காணிக்கப்படும்." },
};
export const t = (key: keyof typeof STRINGS, lang: Lang) => STRINGS[key]?.[lang] ?? STRINGS[key]?.en ?? key;
export const loadLang = () => loadStore<Lang>("language", "en");
export const saveLang = (v: Lang) => saveStore("language", v);

// ---------- 4 COD / 5 returns / 6 calendar / 7 rating summary ----------
export const codParcels = (list: Parcel[]) =>
  list.filter((p) => p.codAmount && !p.hidePrice && p.status !== "delivered");
export const codTotal = (list: Parcel[]) => codParcels(list).reduce((sum, p) =>
  sum + (Number(String(p.codAmount).replace(/[^\d.]/g, "")) || 0), 0);
export function returnParcel(p: Parcel, returnTrackingId: string, courier = p.courier): Parcel {
  const r: Parcel = { id: uid(), trackingId: normalizeTrackingId(returnTrackingId),
    courier, item: `Return · ${p.item}`, status: "shipped", source: "manual",
    eta: "", timeline: makeTimeline("shipped"), store: p.store,
    orderId: p.orderId, isReturn: true, returnOf: p.trackingId,
    originCity: p.destinationCity, destinationCity: p.originCity };
  r.eta = etaFor(r);
  return r;
}
export interface CalendarDay { date: Date; label: string; parcels: Parcel[] }
export function deliveryCalendar(list: Parcel[], days = 7): CalendarDay[] {
  const out: CalendarDay[] = [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let i = 0; i < days; i++) {
    const date = new Date(today); date.setDate(today.getDate() + i);
    const parcels = list.filter((p) => {
      if (p.status === "delivered") return false;
      const eta = parseEtaDate(p.expectedDelivery) ?? parseEtaDate(p.eta);
      if (eta) return eta.toDateString() === date.toDateString();
      return i === 0 && p.status === "out_for_delivery";
    });
    out.push({ date, label: i === 0 ? "Today" : i === 1 ? "Tomorrow"
      : date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }), parcels });
  }
  return out;
}
export function courierRatingSummary(ratings: Rating[], parcels: Parcel[]) {
  const couriers = [...new Set([...ratings.map((r) => r.courier),
    ...parcels.map((p) => p.courier)])];
  return couriers.map((courier) => {
    const mine = ratings.filter((r) => r.courier === courier);
    const delivered = parcels.filter((p) => p.courier === courier && p.status === "delivered").length;
    const active = parcels.filter((p) => p.courier === courier && p.status !== "delivered").length;
    return { courier, avg: mine.length
        ? Math.round((mine.reduce((a, r) => a + r.stars, 0) / mine.length) * 10) / 10 : null,
      count: mine.length, delivered, active };
  }).sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0));
}

// ---------- 14. OTP vault ----------
// Native: expo-secure-store (Keychain/Keystore). Web/PWA: AES-GCM
// ciphertext in localStorage with a non-extractable device key in
// IndexedDB — never plaintext. Legacy plaintext (v1) is migrated to
// encrypted storage on first load and then deleted. If WebCrypto /
// IndexedDB is unavailable, saving is refused rather than falling
// back to plaintext. Note: this protects against casual storage
// inspection, not against a script running on this origin.
export interface OtpEntry { id: string; label: string; trackingId?: string; code: string; at: string }
const OTP_KEY = "dacovo.otpVault.v1";        // legacy plaintext / native key
const OTP_ENC_KEY = "dacovo.otpVault.enc.v2"; // web ciphertext
export const otpVaultWarning = (): string | null => Platform.OS === "web"
  ? "On the web/PWA, OTPs are encrypted on this device (AES-GCM) and never stored in plain text. Anyone with this unlocked browser profile could still open the vault — delete OTPs after delivery and never share an OTP with a caller."
  : null;

const bytesToB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const b64ToBytes = (s: string) =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function idb<T>(mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("dacovo-vault", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("keys", mode);
      const req = run(tx.objectStore("keys"));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => open.result.close();
    };
  });
}
async function webVaultKey(): Promise<CryptoKey> {
  if (typeof crypto === "undefined" || !crypto.subtle
      || typeof indexedDB === "undefined") {
    throw new Error("Encrypted OTP vault is unavailable in this browser, "
      + "so the OTP was not saved in plain text.");
  }
  const existing = await idb<CryptoKey | undefined>("readonly",
    (store) => store.get("otp"));
  if (existing) return existing;
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await idb("readwrite", (store) => store.put(key, "otp"));
  return key;
}
async function webEncrypt(plain: string): Promise<string> {
  const key = await webVaultKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key,
    new TextEncoder().encode(plain));
  return JSON.stringify({ v: 2, iv: bytesToB64(iv),
    data: bytesToB64(new Uint8Array(data)) });
}
async function webDecrypt(raw: string): Promise<string> {
  const obj = JSON.parse(raw) as { iv: string; data: string };
  const key = await webVaultKey();
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64ToBytes(obj.iv) }, key, b64ToBytes(obj.data));
  return new TextDecoder().decode(plain);
}
async function nativeSecure() {
  const S = await import("expo-secure-store");
  if (!(await S.isAvailableAsync())) throw new Error("Secure storage unavailable");
  return S;
}
export async function loadOtps(): Promise<OtpEntry[]> {
  try {
    if (Platform.OS === "web") {
      const enc = await AsyncStorage.getItem(OTP_ENC_KEY);
      if (enc) return JSON.parse(await webDecrypt(enc)) as OtpEntry[];
      const legacy = await AsyncStorage.getItem(OTP_KEY);
      if (!legacy) return [];
      const entries = JSON.parse(legacy) as OtpEntry[];
      // Migrate plaintext -> ciphertext, then delete the plaintext.
      await saveOtps(entries);
      await AsyncStorage.removeItem(OTP_KEY);
      return entries;
    }
    const S = await nativeSecure();
    const raw = await S.getItemAsync(OTP_KEY);
    if (raw) return JSON.parse(raw) as OtpEntry[];
    const legacy = await AsyncStorage.getItem(OTP_KEY);
    if (!legacy) return [];
    const entries = JSON.parse(legacy) as OtpEntry[];
    await saveOtps(entries);
    await AsyncStorage.removeItem(OTP_KEY);
    return entries;
  } catch { return []; }
}
export async function saveOtps(v: OtpEntry[]): Promise<void> {
  const plain = JSON.stringify(v);
  if (Platform.OS === "web") {
    await AsyncStorage.setItem(OTP_ENC_KEY, await webEncrypt(plain));
    await AsyncStorage.removeItem(OTP_KEY);
    return;
  }
  const S = await nativeSecure();
  await S.setItemAsync(OTP_KEY, plain);
  await AsyncStorage.removeItem(OTP_KEY);
}
export const maskOtp = (code: string, show: boolean) =>
  show ? code : "•".repeat(Math.max(4, code.length));

// ---------- 16. Pincode serviceability / 18. compare / 17. pickup ----------
const PIN_REGION: Record<string, string> = { "1": "Delhi / North", "2": "UP / Uttarakhand",
  "3": "Gujarat / Rajasthan", "4": "Maharashtra / MP / Chhattisgarh",
  "5": "Telangana / AP / Karnataka", "6": "Tamil Nadu / Kerala",
  "7": "West Bengal / North-East", "8": "Bihar / Jharkhand / Odisha", "9": "Punjab / Haryana / HP / J&K" };
export function pincodeServiceability(pin: string) {
  const clean = pin.trim();
  if (!/^[1-9]\d{5}$/.test(clean)) return null;
  const remote = /^(79|83|84|85|86|87|88|89|18|19)/.test(clean);
  const couriers = ["Delhivery", "Blue Dart", "DTDC", "Ekart", "India Post",
    "Xpressbees", "Shadowfax"].map((courier, i) => ({
    courier, serviceable: !(remote && (courier === "Shadowfax" || courier === "Ekart")),
    cod: courier !== "Blue Dart" || !remote,
    days: remote ? `${3 + (i % 3)}–${6 + (i % 3)} days` : `${1 + (i % 2)}–${3 + (i % 2)} days`,
  }));
  return { pincode: clean, region: PIN_REGION[clean[0]], remote, couriers,
    note: "Indicative serviceability from pincode zone — confirm exact service on the courier site before booking." };
}
export const compareCouriers = estimateShipping;

// ---------- 10. Widget / Live Activity snapshot ----------
export function widgetSnapshot(list: Parcel[]) {
  const active = list.filter((p) => p.status !== "delivered");
  const next = active.find((p) => p.status === "out_for_delivery") ?? active[0];
  return { updatedAt: new Date().toISOString(), active: active.length,
    outToday: list.filter((p) => p.status === "out_for_delivery").length,
    codDue: codTotal(list),
    next: next ? { item: next.item, courier: next.courier,
      status: next.status, eta: etaFor(next), city: next.currentCity ?? null } : null };
}
export async function saveWidgetSnapshot(list: Parcel[]): Promise<void> {
  await saveStore("widgetSnapshot", widgetSnapshot(list));
}
