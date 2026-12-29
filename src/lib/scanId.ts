/** Pull a tracking ID out of scanned barcode/QR text. QR codes often
 * hold a tracking URL — prefer labelled/query values, else the longest
 * ID-shaped token. Returns "" when nothing ID-shaped is found. */
export function extractTrackingId(raw: string): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const labelled = text.match(
    /(?:tracking|awb|waybill|consignment|shipment)[^A-Za-z0-9]{0,12}([A-Za-z0-9][A-Za-z0-9-]{4,49})/i);
  // Every supported courier's ID contains a digit; without one the
  // "labelled" match is just the next English word ("tracking: delivery").
  if (labelled && /\d/.test(labelled[1])) return labelled[1].toUpperCase();
  try {
    const url = new URL(text);
    for (const key of ["trackingId", "tracking_id", "awb", "id", "q"]) {
      const v = url.searchParams.get(key);
      if (v && /^[A-Za-z0-9][A-Za-z0-9-]{4,49}$/.test(v)) return v.toUpperCase();
    }
    const seg = url.pathname.split("/").filter(Boolean).pop() ?? "";
    if (/^[A-Za-z0-9][A-Za-z0-9-]{4,49}$/.test(seg) && /\d/.test(seg)) {
      return seg.toUpperCase();
    }
    // A URL with no ID in it (e.g. a plain website QR) has no tracking
    // ID — don't fall through and return the domain as one.
    return "";
  } catch { /* not a URL */ }
  const tokens = text.toUpperCase().match(/[A-Z0-9][A-Z0-9-]{4,49}/g) ?? [];
  const withDigit = tokens.filter((t) => /\d/.test(t));
  return withDigit.sort((a, b) => b.length - a.length)[0] ?? "";
}
