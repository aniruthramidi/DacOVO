/** Pull a tracking ID out of scanned barcode/QR text. QR codes often
 * hold a tracking URL — prefer labelled/query values, else the longest
 * ID-shaped token. Returns "" when nothing ID-shaped is found. */
export function extractTrackingId(raw: string): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const labelled = text.match(
    /(?:tracking|awb|waybill|consignment|shipment)[^A-Za-z0-9]{0,12}([A-Za-z0-9][A-Za-z0-9-]{4,49})/i);
  if (labelled) return labelled[1].toUpperCase();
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
  } catch { /* not a URL */ }
  const tokens = text.toUpperCase().match(/[A-Z0-9][A-Z0-9-]{4,49}/g) ?? [];
  const withDigit = tokens.filter((t) => /\d/.test(t));
  const best = (withDigit.length ? withDigit : tokens)
    .sort((a, b) => b.length - a.length)[0];
  return best ?? "";
}
