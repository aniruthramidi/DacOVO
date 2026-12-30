import { CITIES, distanceKm, findCity } from "./cities";

/** Transparent local estimate model — mirrors backend/app/shipping.py.
 * Runs on-device so the PWA estimator works instantly; it is an
 * estimate range, never a live courier quote. */
export interface EstimateInput {
  origin: string; destination: string; weightKg: number;
  lengthCm?: number; widthCm?: number; heightCm?: number;
  parcelType: "document" | "standard" | "fragile"; cod: boolean;
}
export interface EstimateResult {
  courier: string; priceLow: number; priceHigh: number;
  daysLow: number; daysHigh: number; cheapest: boolean; fastest: boolean;
  live?: boolean; serviceable?: boolean; cod?: boolean; rating?: number;
}
export interface Estimate {
  origin: string; destination: string; distanceKm: number; zone: string;
  chargeableWeightKg: number; volumetricWeightKg: number;
  results: EstimateResult[]; note: string; source?: "live" | "estimate";
}

const COURIERS: [string, number, number, number, number][] = [
  ["Delhivery", 55, 32, 40, 1.0], ["Blue Dart", 95, 55, 60, 0.7],
  ["DTDC", 60, 35, 45, 1.1], ["Ekart", 50, 30, 40, 1.0],
  ["India Post", 40, 22, 30, 1.5], ["Xpressbees", 52, 31, 40, 1.05],
  ["Shadowfax", 58, 34, 45, 0.9],
];
const TYPE_MULT = { document: 0.8, standard: 1, fragile: 1.15 };
const PIN_ZONE: Record<string, [number, number]> = {
  "1": [28.6, 77.2], "2": [26.8, 80.9], "3": [23.0, 72.6],
  "4": [19.1, 72.9], "5": [17.4, 78.5], "6": [13.1, 80.3],
  "7": [22.6, 88.4], "8": [25.6, 85.1], "9": [30.7, 76.8],
};

function resolve(place: string) {
  const text = typeof place === "string" ? place.trim() : "";
  if (/^[1-9]\d{5}$/.test(text)) {
    const [lat, lng] = PIN_ZONE[text[0]];
    return { label: text, name: text, state: "", lat, lng };
  }
  const city = findCity(text);
  return city ? { ...city, label: city.name } : null;
}

export function estimateShipping(input: EstimateInput): Estimate {
  const a = resolve(input.origin), b = resolve(input.destination);
  if (!a || !b) throw new Error("Enter a valid pincode or city for both places.");
  // Guard the maths below: a NaN/negative weight used to flow through
  // into NaN prices instead of an error the UI can show. The caps
  // mirror the backend estimator (weight <= 100 kg, each dimension
  // <= 300 cm, known parcel type) so the on-device fallback accepts
  // exactly what the API accepts — an unknown type or a huge
  // weight/dimension otherwise produced NaN/Infinity prices here
  // while the backend rejected the same input.
  if (!Number.isFinite(input.weightKg) || input.weightKg <= 0
      || input.weightKg > 100) {
    throw new Error("Enter a valid weight in kg (up to 100 kg).");
  }
  const dims = [input.lengthCm, input.widthCm, input.heightCm];
  if (dims.some((d) => d !== undefined)
      && dims.some((d) => d === undefined || !Number.isFinite(d) || d <= 0)) {
    throw new Error("Enter all three dimensions in cm, or leave them empty.");
  }
  if (dims.some((d) => d !== undefined && d > 300)) {
    throw new Error("Dimensions must be up to 300 cm each.");
  }
  const typeMult = TYPE_MULT[input.parcelType] as number | undefined;
  if (typeMult === undefined) {
    throw new Error("Choose a parcel type: document, standard or fragile.");
  }
  const volumetric = input.lengthCm && input.widthCm && input.heightCm
    ? (input.lengthCm * input.widthCm * input.heightCm) / 5000 : 0;
  const slabs = Math.max(1, Math.ceil(Math.max(input.weightKg, volumetric) / 0.5));
  const km = distanceKm(a, b);
  const [zone, zoneMult, baseDays] = km < 80 ? ["Local", 0.75, 1] as const
    : km < 500 ? ["Regional", 1, 2] as const
    : km < 1200 ? ["National", 1.35, 3] as const
    : ["Long distance", 1.7, 4] as const;
  const results: EstimateResult[] = COURIERS.map(([courier, base, per, codFee, speed]) => {
    let price = (base + per * (slabs - 1)) * zoneMult * typeMult;
    if (input.cod) price += codFee;
    const priceLow = Math.max(20, Math.round((price * 0.85) / 5) * 5);
    const daysLow = Math.max(1, Math.round(baseDays * speed));
    return { courier, priceLow,
      priceHigh: Math.max(priceLow + 10, Math.round((price * 1.15) / 5) * 5),
      daysLow, daysHigh: daysLow + 2, cheapest: false, fastest: false };
  });
  const cheapest = results.reduce((m, r) => (r.priceLow < m.priceLow ? r : m));
  const fastest = results.reduce((m, r) =>
    r.daysLow < m.daysLow || (r.daysLow === m.daysLow && r.priceLow < m.priceLow) ? r : m);
  cheapest.cheapest = true; fastest.fastest = true;
  results.sort((x, y) => x.priceLow - y.priceLow);
  return { origin: a.label, destination: b.label, distanceKm: km, zone,
    chargeableWeightKg: slabs * 0.5,
    volumetricWeightKg: Math.round(volumetric * 100) / 100, results,
    source: "estimate", note: "Estimate only — not a live courier quote. Final price depends on exact pincode, pickup and courier slab rules." };
}

export const CITY_NAMES = CITIES.map((c) => c.name);
