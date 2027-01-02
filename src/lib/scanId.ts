/** Pull a tracking ID out of scanned barcode/QR text. QR codes often
 * hold a tracking URL — prefer labelled/query values, else the longest
 * ID-shaped token. Returns "" when nothing ID-shaped is found. */

// Every supported courier's ID contains a digit and is 5-50 chars.
// Without the digit rule a plain word ("tracking: delivery",
// "?awb=DELIVERY") gets invented into an ID and added as a parcel.
function asTrackingId(value: string): string {
  // Dots/underscores/spaces inside a copied ID are separators, not
  // part of it ("SF.12345678", "?awb=ABC%20123456"): joining them
  // keeps the whole ID instead of truncating to the numeric tail,
  // which then tracked the wrong parcel. A date is not an ID, in any
  // separator style: dotted (02.01.2027), hyphenated (02-01-2027)
  // and ISO (2027-01-02) all used to pass as IDs.
  const cleaned = value.trim().replace(/[-._]+$/, "");
  if (/^\d{1,2}[._-]\d{1,2}[._-]\d{2,4}$/.test(cleaned)
      || /^\d{4}-\d{1,2}-\d{1,2}$/.test(cleaned)) return "";
  const id = cleaned.replace(/[._\s]+/g, "").toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{4,49}$/.test(id) && /\d/.test(id) ? id : "";
}

export function extractTrackingId(raw: string): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const labelled = text.match(
    /(?:tracking|awb|waybill|consignment|shipment)[^A-Za-z0-9]{0,12}([A-Za-z0-9][A-Za-z0-9._-]*)/i);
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
      // Query keys vary by courier (?awbNo=, ?trackingNumber=,
      // ?consignmentNo=): match on the key with case/separators
      // stripped, explicit ID keys before the generic id/q.
      const params = new Map<string, string>();
      for (const [key, value] of url.searchParams) {
        const norm = key.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!params.has(norm)) params.set(norm, value);
      }
      for (const key of ["trackingid", "trackingno", "trackingnumber",
          "awb", "awbno", "awbnumber", "waybill", "waybillno",
          "consignment", "consignmentno", "shipmentid", "id", "q"]) {
        const id = asTrackingId(params.get(key) ?? "");
        if (id) return id;
      }
      // The ID is not always the last path segment
      // (/track/ABC123456/details) and hash-routed trackers put it
      // after # (/track/ABC123456). Prefer the segment right after
      // a track/package-style keyword, else the longest ID-shaped
      // segment; keyword segments themselves ("track-v2") are path
      // words, never IDs.
      const decode = (s: string) => {
        try { return decodeURIComponent(s); } catch { return s; }
      };
      const segs = [...url.pathname.split("/"),
        ...url.hash.replace(/^#\/?/, "").split("/")]
        .filter(Boolean).map(decode);
      const isKeyword = (s: string) =>
        /^(track|tracking|package|shipment|delivery|awb|waybill|consignment)[-_]?v?\d*$/i
          .test(s);
      for (let i = 0; i + 1 < segs.length; i++) {
        if (!isKeyword(segs[i])) continue;
        const id = asTrackingId(segs[i + 1]);
        if (id) return id;
      }
      const candidates = segs.filter((s) => !isKeyword(s))
        .map(asTrackingId).filter(Boolean);
      // A URL with no ID in it (e.g. a plain website QR) has no
      // tracking ID — don't fall through and return the domain as one.
      return candidates.sort((a, b) => b.length - a.length)[0] ?? "";
    } catch { /* malformed URL: fall through to the token scan */ }
  }
  // Whole tokens only, so an over-long token is rejected instead of
  // being truncated into a different, invented ID.
  const tokens = (text.toUpperCase()
    .match(/[A-Z0-9]+(?:[-._][A-Z0-9]+)*/g) ?? [])
    .map(asTrackingId).filter(Boolean);
  return tokens.sort((a, b) => b.length - a.length)[0] ?? "";
}
