from __future__ import annotations
from typing import Optional
"""Extract parcel info from shipping-email text.

Pure functions, no network. Patterns cover common Indian senders:
Amazon, Flipkart, Myntra, Meesho, Delhivery, Blue Dart, DTDC, Ekart.
Returns dicts: {tracking_id, courier, item, status, source}
"""
import re
from .cities import find_cities_in_text

COURIERS = {
    "delhivery": "Delhivery", "blue dart": "Blue Dart", "bluedart": "Blue Dart",
    "dtdc": "DTDC", "ekart": "Ekart", "india post": "India Post",
    "xpressbees": "Xpressbees", "shadowfax": "Shadowfax",
    "amazon": "Amazon", "flipkart": "Flipkart", "myntra": "Myntra", "meesho": "Meesho",
}
SENDERS = [
    ("amazon", "Amazon"), ("flipkart", "Flipkart"), ("myntra", "Myntra"),
    ("meesho", "Meesho"), ("delhivery", "Delhivery"), ("bluedart", "Blue Dart"),
    ("blue dart", "Blue Dart"), ("dtdc", "DTDC"), ("ekart", "Ekart"),
]
# labelled tracking ids first (most reliable)
LABELLED = re.compile(
    r"(?:tracking\s*(?:id|number|no\.?|#)?|awb\s*(?:no\.?|number)?|waybill(?:\s*no\.?)?|"
    r"shipment\s*(?:id|no\.?)?|consignment\s*(?:no\.?)?)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-]{5,24})",
    re.I)
# courier-specific bare patterns
BARE = [
    ("Delhivery", re.compile(r"\b(\d{12,14})\b")),                    # Delhivery AWB digits
    ("Blue Dart", re.compile(r"\b(\d{9,11})\b")),
    ("DTDC", re.compile(r"\b([A-Z]\d{8,10})\b")),
    ("Ekart", re.compile(r"\b(FMPC\d{8,}|WSR\d{8,}|[A-Z]{4}\d{10})\b")),
    ("India Post", re.compile(r"\b([A-Z]{2}\d{9}IN)\b")),
    ("Amazon", re.compile(r"\b(TBA\d{10,})\b", re.I)),
    ("Xpressbees", re.compile(r"\b(\d{12,15})\b")),
    ("Shadowfax", re.compile(r"\b(SF\d{8,})\b", re.I)),
]
ITEM = re.compile(
    r"(?:your (?:order|item|package)(?: of)?|item|product|ordered)[:\s]+[\"']?([^\n\"'.]{3,80})", re.I)
STATUS_WORDS = [
    ("delivered", "delivered"), ("out for delivery", "out_for_delivery"),
    ("arriving today", "out_for_delivery"), ("shipped", "shipped"),
    ("dispatched", "shipped"), ("on the way", "shipped"), ("on its way", "shipped"),
    ("order placed", "ordered"), ("ordered", "ordered"),
]

def detect_courier(text: str, sender: str = "") -> Optional[str]:
    hay = f"{sender} {text}".lower()
    for key, name in SENDERS:
        if key in hay:
            # a marketplace email may name the actual courier; prefer courier names
            if name in ("Amazon", "Flipkart", "Myntra", "Meesho"):
                for k2, n2 in SENDERS:
                    if n2 not in ("Amazon", "Flipkart", "Myntra", "Meesho") and k2 in text.lower():
                        return n2
            return name
    return None

def detect_status(text: str) -> str:
    low = text.lower()
    for word, status in STATUS_WORDS:
        if word in low:
            return status
    return "shipped"

def parse_email(subject: str = "", body: str = "", sender: str = "") -> Optional[dict]:
    text = f"{subject}\n{body}"
    courier = detect_courier(text, sender)
    tracking_id = None
    for m in LABELLED.finditer(text):
        cand = m.group(1).strip("-").upper()
        if any(ch.isdigit() for ch in cand):  # real IDs contain digits; skip words like UPDATE
            tracking_id = cand
            break
    if not tracking_id and courier:
        for name, pat in BARE:
            if name == courier:
                m = pat.search(text)
                if m:
                    tracking_id = m.group(1).upper()
                break
    if not tracking_id:
        # last resort: any courier pattern
        for name, pat in BARE:
            m = pat.search(text)
            if m:
                tracking_id, courier = m.group(1).upper(), courier or name
                break
    if not tracking_id:
        return None
    item = None
    m = ITEM.search(text)
    if m:
        item = m.group(1).strip(" -:")[:80] or None
    cities = find_cities_in_text(text)
    names = [c["name"] for c in cities]
    origin = destination = current = None
    low = text.lower()
    for c in cities:
        n = c["name"].lower()
        if re.search(rf"\b(?:from|dispatched from|shipped from|origin)[:\s]+{re.escape(n)}\b", low):
            origin = c["name"]
        if re.search(rf"\b(?:to|deliver(?:y|ing)? to|destination)[:\s]+{re.escape(n)}\b", low):
            destination = c["name"]
        if re.search(rf"\b(?:reached|arrived (?:at|in)|now in|currently in|out for delivery in)[:\s]+{re.escape(n)}\b", low):
            current = c["name"]
    if not origin and len(names) >= 2:
        origin = names[0]
    if not destination and len(names) >= 2:
        destination = names[-1] if names[-1] != origin else None
    if not current and names:
        current = names[-1]
    return {"tracking_id": tracking_id, "courier": courier or "Other",
            "item": item, "status": detect_status(text),
            "source": sender or courier or "email",
            "cities": cities, "origin_city": origin,
            "destination_city": destination, "current_city": current}
