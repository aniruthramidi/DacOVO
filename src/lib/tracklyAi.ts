/**
 * Trackly AI — a small on-device delivery-window model.
 *
 * No external AI API, nothing leaves the phone. It blends courier
 * priors, route distance, current status, time since the last scan,
 * weekday effects, and aggregates learned locally from the user's own
 * delivered parcels (counts/averages only — see tracklyAiStore).
 * Output is an estimate, never a guarantee.
 */

export interface AiParcel {
  courier: string;
  status: string;
  originCity?: string;
  destinationCity?: string;
  currentCity?: string;
  emailDate?: string;
  liveUpdatedAt?: string;
  routePoints?: { city: string; datetime?: string | null }[];
}

export interface CourierAggregate {
  count: number;
  totalDays: number;
  totalDaysSq: number;
}
export type AiAggregates = Record<string, CourierAggregate>;

/** Typical total transit days per courier (prior before learning). */
const COURIER_PRIOR_DAYS: Record<string, number> = {
  "Amazon": 2.5, "Blue Dart": 2, "Shadowfax": 2.5, "Ekart": 3,
  "DTDC": 3, "Delhivery": 3.5, "Xpressbees": 3.5, "Shiprocket": 3.5,
  "ST Courier": 3, "Professional Couriers": 3.5, "Franch Express": 3.5,
  "AKR Express": 4, "Shree Maruti": 4, "Flipkart": 3, "India Post": 5,
};
const DEFAULT_PRIOR_DAYS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parseTime(value?: string | null): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

export function firstScanTime(p: AiParcel): number | null {
  for (const pt of p.routePoints ?? []) {
    const t = parseTime(pt.datetime);
    if (t) return t;
  }
  return parseTime(p.emailDate);
}
export function lastScanTime(p: AiParcel): number | null {
  const points = p.routePoints ?? [];
  for (let i = points.length - 1; i >= 0; i--) {
    const t = parseTime(points[i].datetime);
    if (t) return t;
  }
  return parseTime(p.liveUpdatedAt);
}

/** Observed transit duration of a delivered parcel, if measurable. */
export function deliveredDurationDays(p: AiParcel): number | null {
  if (p.status !== "delivered") return null;
  const start = firstScanTime(p);
  const end = lastScanTime(p) ?? parseTime(p.liveUpdatedAt);
  if (!start || !end || end <= start) return null;
  const days = (end - start) / DAY_MS;
  return days >= 0.2 && days <= 30 ? days : null;
}

/** Fold one delivered parcel into the aggregates (pure). */
export function learnFromDelivered(agg: AiAggregates, courier: string,
    days: number): AiAggregates {
  const cur = agg[courier] ?? { count: 0, totalDays: 0, totalDaysSq: 0 };
  return { ...agg, [courier]: {
    count: cur.count + 1,
    totalDays: cur.totalDays + days,
    totalDaysSq: cur.totalDaysSq + days * days,
  } };
}

export interface AiPrediction {
  /** e.g. "Thu–Fri" or "today" */
  windowLabel: string;
  remainingDays: number;
  delayRisk: "low" | "medium" | "high";
  basis: string;
  learnedFrom: number;
}

export function predictDelivery(p: AiParcel, aggregates: AiAggregates,
    routeKm: number | null, now = new Date()): AiPrediction | null {
  if (p.status === "delivered") return null;
  const prior = COURIER_PRIOR_DAYS[p.courier] ?? DEFAULT_PRIOR_DAYS;
  const learned = aggregates[p.courier];
  const learnedCount = learned?.count ?? 0;
  let totalDays = prior;
  let spread = 1;
  if (learned && learnedCount > 0) {
    const mean = learned.totalDays / learnedCount;
    // Bayesian-ish blend: history outweighs the prior as it grows.
    const weight = learnedCount / (learnedCount + 3);
    totalDays = prior * (1 - weight) + mean * weight;
    const variance = Math.max(0,
      learned.totalDaysSq / learnedCount - mean * mean);
    spread = Math.min(2.5, Math.max(0.5, Math.sqrt(variance) || 1));
  }
  if (routeKm && routeKm > 400) {
    totalDays += (routeKm - 400) / 900; // long-haul legs add time
  }

  const start = firstScanTime(p);
  const elapsed = start ? Math.max(0, (now.getTime() - start) / DAY_MS) : 0;
  let remaining = totalDays - elapsed;
  // Status floor/cap: out-for-delivery is today-ish, ordered is full.
  if (p.status === "out_for_delivery") remaining = Math.min(remaining, 0.4);
  if (p.status === "ordered") remaining = Math.max(remaining, totalDays * 0.8);
  if (p.status === "exception") remaining += 1.5;

  const lastScan = lastScanTime(p);
  const gapHours = lastScan
    ? Math.max(0, (now.getTime() - lastScan) / 3600000) : null;
  let riskScore = 0;
  if (gapHours !== null) {
    if (gapHours > 96) { remaining += 1.5; riskScore += 3; }
    else if (gapHours > 48) { remaining += 0.75; riskScore += 2; }
    else if (gapHours > 24) riskScore += 1;
  }
  if (p.status === "exception") riskScore += 3;
  if (elapsed > totalDays + 1) riskScore += 2; // already overdue vs model
  if (now.getDay() === 0) remaining += 0.4; // Sunday slowdown
  remaining = Math.max(0.1, remaining);

  const center = new Date(now.getTime() + remaining * DAY_MS);
  const lo = new Date(center.getTime() - (spread / 2) * DAY_MS);
  const hi = new Date(center.getTime() + (spread / 2) * DAY_MS);
  const sameDay = (d: Date) => d.toDateString() === now.toDateString();
  const windowLabel = remaining < 0.6
    ? (sameDay(center) ? "today" : "tomorrow")
    : lo.toDateString() === hi.toDateString()
      ? DAYS[center.getDay()]
      : `${DAYS[lo.getDay()]}–${DAYS[hi.getDay()]}`;

  const basisParts = [
    `${p.courier} typical ${totalDays.toFixed(1)}-day transit`,
    routeKm ? `${routeKm.toLocaleString("en-IN")} km route` : null,
    gapHours !== null
      ? `last scan ${gapHours < 1 ? "just now"
          : gapHours < 48 ? `${Math.round(gapHours)}h ago`
          : `${Math.round(gapHours / 24)}d ago`}` : null,
    learnedCount
      ? `${learnedCount} of your delivered ${p.courier} parcel${learnedCount === 1 ? "" : "s"}`
      : null,
  ].filter(Boolean);

  return {
    windowLabel,
    remainingDays: Math.round(remaining * 10) / 10,
    delayRisk: riskScore >= 3 ? "high" : riskScore >= 1 ? "medium" : "low",
    basis: basisParts.join(", "),
    learnedFrom: learnedCount,
  };
}
