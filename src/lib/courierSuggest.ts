/** Guess the shipping partner from a tracking ID's format, so the user
 * usually only has to paste the ID. Suggestions only — the user can
 * always pick a different partner, and a manual pick is never overridden. */
export interface CourierSuggestion {
  courier: string;
  /** 0-100. >=85 is strong enough to pre-select. */
  confidence: number;
  reason: string;
}

export const STRONG_CONFIDENCE = 85;

const RULES: { courier: string; pattern: RegExp; confidence: number; reason: string }[] = [
  { courier: "Amazon", pattern: /^TBA\d{10,}$/, confidence: 98,
    reason: "Amazon IDs start with TBA" },
  { courier: "India Post", pattern: /^[A-Z]{2}\d{9}IN$/, confidence: 98,
    reason: "India Post format, ends with IN" },
  // One rule for FMP/FMPC/FMPP (previously two overlapping rules,
  // the first with a reason that did not match its own pattern).
  { courier: "Ekart", pattern: /^FMP[CP]?\d{8,}$/, confidence: 95,
    reason: "Ekart IDs start with FMPC/FMPP" },
  { courier: "Ekart", pattern: /^WSR\d{8,}$/, confidence: 90,
    reason: "Ekart IDs can start with WSR" },
  { courier: "Shadowfax", pattern: /^SF\d{8,}$/, confidence: 90,
    reason: "Shadowfax IDs start with SF" },
  { courier: "DTDC", pattern: /^[A-Z]\d{8,10}$/, confidence: 75,
    reason: "DTDC format: one letter + numbers" },
  { courier: "Delhivery", pattern: /^\d{12,14}$/, confidence: 70,
    reason: "Delhivery uses long numeric IDs" },
  { courier: "Blue Dart", pattern: /^\d{9,11}$/, confidence: 65,
    reason: "Blue Dart uses 9-11 digit AWBs" },
  { courier: "Shiprocket", pattern: /^SR\d{8,}$/, confidence: 60,
    reason: "Shiprocket IDs can start with SR" },
  { courier: "Xpressbees", pattern: /^\d{12,15}$/, confidence: 55,
    reason: "Xpressbees also uses long numeric IDs" },
  { courier: "Ekart", pattern: /^[A-Z]{4}\d{10}$/, confidence: 50,
    reason: "Ekart-style letter + number format" },
];

export function suggestCouriers(trackingId: string): CourierSuggestion[] {
  // IDs arrive from paste/import parsing: tolerate nullish input and
  // the separators people copy along with the ID (spaces, hyphens,
  // dots, underscores) instead of crashing or missing the match.
  const raw = typeof trackingId === "string" ? trackingId : "";
  const id = raw.trim().toUpperCase().replace(/[\s\-._]/g, "");
  if (id.length < 6) return [];
  const best = new Map<string, CourierSuggestion>();
  for (const rule of RULES) {
    if (!rule.pattern.test(id)) continue;
    const prev = best.get(rule.courier);
    if (!prev || rule.confidence > prev.confidence) {
      best.set(rule.courier, { courier: rule.courier,
        confidence: rule.confidence, reason: rule.reason });
    }
  }
  return [...best.values()].sort((a, b) => b.confidence - a.confidence);
}

export function confidenceLabel(confidence: number): string {
  return confidence >= STRONG_CONFIDENCE ? "Strong match"
    : confidence >= 65 ? "Likely" : "Possible";
}
