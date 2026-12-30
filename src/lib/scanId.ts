/** Pull a tracking ID out of scanned barcode/QR text. QR codes often
 * hold a tracking URL — prefer labelled/query values, else the longest
 * ID-shaped token. Returns "" when nothing ID-shaped is found. */

// Every supported courier's ID contains a digit and is 5-50 chars.
// Without the digit rule a plain word ("tracking: delivery",
// "?awb=DELIVERY") gets invented into an ID and added as a parcel.
function asTrackingId(value: string): string {
  const id = value.replace(/-+$/, "").toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{4,49}$/.test(id) && /\d/.test(id) ? id : "";
}

export function extractTrackingId(raw: string): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const labelled = text.match(
    /(?:tracking|awb|waybill|consignment|shipment)[^A-Za-z0-9]{0,12}([A-Za-z0-9][A-Za-z0-9-]*)/i);
  if (labelled) {
    const id = asTrackingId(labelled[1]);
    if (id) return id;
  }
  // Only a bare http(s) URL gets URL parsing: "Note: ABC123456" would
  // otherwise parse with scheme "note:" and lose the ID, and a URL
  // inside a sentence is handled by the token scan below.
  if (/^https?:\/\//i.test(text)) {
    try {
      // Sentence punctuation stuck to a pasted link is not part of it.
      const url = new URL(text.replace(/[).,;!?]+$/, ""));
      for (const key of ["trackingId", "tracking_id", "awb", "id", "q"]) {
        const id = asTrackingId(url.searchParams.get(key) ?? "");
        if (id) return id;
      }
      const seg = url.pathname.split("/").filter(Boolean).pop() ?? "";
      // A URL with no ID in it (e.g. a plain website QR) has no
      // tracking ID — don't fall through and return the domain as one.
      return asTrackingId(seg);
    } catch { /* malformed URL: fall through to the token scan */ }
  }
  // Whole tokens only, so an over-long token is rejected instead of
  // being truncated into a different, invented ID.
  const tokens = (text.toUpperCase().match(/[A-Z0-9][A-Z0-9-]*/g) ?? [])
    .map(asTrackingId).filter(Boolean);
  return tokens.sort((a, b) => b.length - a.length)[0] ?? "";
}
