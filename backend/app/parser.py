from __future__ import annotations
from typing import Optional
"""Extract parcel + order details from shipping-email text/HTML.

Pure functions, no network. Patterns cover common Indian senders:
Amazon, Flipkart, Myntra, Meesho, Delhivery, Blue Dart, DTDC, Ekart.
Order fields are best-effort: whatever the email actually mentions
(item/product, store, order id, seller, quantity, amount/COD,
expected delivery, product image) is returned; missing stays None.
Python 3.9 compatible (no X | Y annotations at runtime).
"""
import html as _html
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
STORES = [
    ("amazon", "Amazon"), ("flipkart", "Flipkart"), ("myntra", "Myntra"),
    ("meesho", "Meesho"), ("ajio", "AJIO"), ("nykaa", "Nykaa"),
    ("jiomart", "JioMart"), ("snapdeal", "Snapdeal"), ("croma", "Croma"),
    ("tatacliq", "Tata CLiQ"), ("tata cliq", "Tata CLiQ"),
]
LABELLED = re.compile(
    r"(?:tracking\s*(?:id|number|no\.?|#)?|awb\s*(?:no\.?|number)?|waybill(?:\s*no\.?)?|"
    r"shipment\s*(?:id|no\.?)?|consignment\s*(?:no\.?)?)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-]{5,24})",
    re.I)
BARE = [
    ("Delhivery", re.compile(r"\b(\d{12,14})\b")),
    ("Blue Dart", re.compile(r"\b(\d{9,11})\b")),
    ("DTDC", re.compile(r"\b([A-Z]\d{8,10})\b")),
    ("Ekart", re.compile(r"\b(FMPC\d{8,}|WSR\d{8,}|[A-Z]{4}\d{10})\b")),
    ("India Post", re.compile(r"\b([A-Z]{2}\d{9}IN)\b")),
    ("Amazon", re.compile(r"\b(TBA\d{10,})\b", re.I)),
    ("Xpressbees", re.compile(r"\b(\d{12,15})\b")),
    ("Shadowfax", re.compile(r"\b(SF\d{8,})\b", re.I)),
]
STATUS_WORDS = [
    ("delivered", "delivered"), ("out for delivery", "out_for_delivery"),
    ("arriving today", "out_for_delivery"), ("shipped", "shipped"),
    ("dispatched", "shipped"), ("on the way", "shipped"), ("on its way", "shipped"),
    ("order placed", "ordered"), ("ordered", "ordered"),
]
GENERIC_ITEMS = {
    "parcel", "package", "order", "item", "shipment", "your order",
    "your package", "your parcel", "your item", "parcel from email",
    "delhivery parcel",
    "amazon parcel", "flipkart parcel", "myntra parcel", "meesho parcel",
    "has shipped", "has been shipped", "is on the way", "on the way",
}


def detect_courier(text: str, sender: str = "") -> Optional[str]:
    hay = f"{sender} {text}".lower()
    for key, name in SENDERS:
        if key in hay:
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


def _clean(value: Optional[str], limit: int = 120) -> Optional[str]:
    if not value:
        return None
    value = _html.unescape(str(value))
    value = re.sub(r"\s+", " ", value).strip(" \t\r\n-–—:;,.|\"'“”‘’")
    value = re.sub(r"\s+(?:has shipped|has been shipped|is shipped|shipped|"
                   r"is on (?:the|its) way|out for delivery|delivered|"
                   r"arriving (?:today|tomorrow|on|by).*)$", "", value, flags=re.I)
    value = value.strip(" -–—:;,.|\"'")
    return value[:limit].strip() or None


def _first(patterns, text: str, limit: int = 120) -> Optional[str]:
    for pat in patterns:
        m = re.search(pat, text, re.I | re.M)
        if m:
            value = _clean(m.group(1), limit)
            if value:
                return value
    return None


def _detect_store(text: str, sender: str) -> Optional[str]:
    hay = f"{sender}\n{text}".lower()
    for key, name in STORES:
        if key in hay:
            return name
    # Courier emails often say "package from <Brand>" / "order from <Brand>".
    store = _first([
        r"(?:package|parcel|order|shipment)\s+from\s+([A-Za-z][A-Za-z0-9&.'\- ]{1,40}?)(?:\s+(?:is|has|will|containing|with)\b|[.\n,]|$)",
        r"(?:store|brand|merchant|client(?:\s+name)?)\s*[:\-]\s*([^\n,;]{2,50})",
    ], text, 50)
    if store and store.lower() not in GENERIC_ITEMS:
        # A city after "from" is a route, not a store.
        if not find_cities_in_text(store):
            return store
    return None


def _detect_item(text: str, subject: str) -> Optional[str]:
    patterns = [
        r"(?:product\s*name|item\s*name|product|item|title)\s*[:\-]\s*[\"']?([^\n\"']{3,110})",
        r"your\s+(?:order|package|parcel)\s+(?:of|for|containing)\s+[\"']?([^\n\"'.]{3,110}?)(?:\s+(?:has|is|will|was)\b|[.\n]|$)",
        r"(?:order|package|parcel)\s+containing\s+[\"']?([^\n\"'.]{3,110}?)(?:\s+(?:has|is|will|was)\b|[.\n]|$)",
        r"containing\s+[\"']?([^\n\"'.]{3,110}?)(?:\s+(?:has|is|will|was)\b|[.\n]|$)",
        r"you\s+ordered\s+[\"']?([^\n\"'.]{3,110}?)(?:\s+(?:has|is|will|was)\b|[.\n]|$)",
        r"ordered\s*[:\-]\s*[\"']?([^\n\"'.]{3,110})",
        # Subject styles: "Shipped: boAt Airdopes" / "Delivered - Nike Shoes"
        r"^(?:shipped|dispatched|delivered|out for delivery|arriving[^:\-\n]*)\s*[:\-]\s*(.{3,110})$",
        r"your\s+(.{3,90}?)\s+(?:has shipped|is on (?:the|its) way|is out for delivery|was delivered)\b",
    ]
    for source in (text, subject):
        item = _first(patterns, source, 110)
        if item:
            # Drop leading quantity markers like "1 x" / "Qty 2 -"
            item = re.sub(r"^(?:qty\.?\s*)?\d+\s*[x×]\s*", "", item, flags=re.I)
            item = _clean(item, 110)
            if item and item.lower() not in GENERIC_ITEMS \
                    and not re.fullmatch(r"(?:order|package|parcel|item|shipment)"
                                         r"(?:\s+(?:has|is|was).*)?", item, re.I) \
                    and not re.search(r"\b(?:order|package|parcel|shipment)$",
                                      item, re.I):
                return item
    return None


def _detect_order_id(text: str, tracking_id: str) -> Optional[str]:
    patterns = [
        r"order\s*(?:id|number|no\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-]{4,30})",
        r"\b(\d{3}-\d{7}-\d{7})\b",                 # Amazon order id
        r"\b(OD\d{10,22})\b",                        # Flipkart
        r"order\s+([A-Z0-9]{8,24})\b(?=.*\b(?:placed|confirmed|shipped)\b)",
    ]
    for pat in patterns:
        for m in re.finditer(pat, text, re.I | re.M):
            cand = m.group(1).strip("-").upper()
            if cand != tracking_id.upper() and any(c.isdigit() for c in cand):
                return cand
    return None


def _detect_seller(text: str) -> Optional[str]:
    return _first([
        r"(?:sold\s+by|seller(?:\s+name)?|merchant|shipper|fulfilled\s+by)\s*[:\-]?\s*([^\n,;.]{2,60})",
    ], text, 60)


def _detect_quantity(text: str) -> Optional[int]:
    m = re.search(r"(?:quantity|qty\.?|units?)\s*[:\-]?\s*(\d{1,3})\b", text, re.I)
    if not m:
        m = re.search(r"\b(\d{1,3})\s*[x×]\s+[A-Za-z]", text)
    if m:
        qty = int(m.group(1))
        if 1 <= qty <= 999:
            return qty
    return None


def _money(value: str) -> Optional[str]:
    value = value.replace(",", "").strip()
    try:
        amount = float(value)
    except ValueError:
        return None
    if amount <= 0:
        return None
    formatted = f"{amount:,.2f}".rstrip("0").rstrip(".")
    return "₹" + formatted


def _detect_amounts(text: str):
    cod = None
    m = re.search(
        r"(?:cod|cash\s+on\s+delivery|collect|pay(?:able)?\s+(?:at|on)\s+delivery|"
        r"amount\s+to\s+(?:pay|collect)|keep\s+ready)"
        r"[^₹\d\n]{0,40}(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)", text, re.I)
    if m:
        cod = _money(m.group(1))
    amount = None
    m = re.search(
        r"(?:order\s+total|total\s+amount|grand\s+total|amount\s+paid|"
        r"total\s+payable|invoice\s+amount|price|total)"
        r"\s*[:\-]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)", text, re.I)
    if m:
        amount = _money(m.group(1))
    if amount is None and cod is None:
        # A lone rupee figure in a shipping email is usually the order value.
        figures = re.findall(r"(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)", text, re.I)
        if len(figures) == 1:
            amount = _money(figures[0])
    return amount, cod


def _detect_expected(text: str) -> Optional[str]:
    value = _first([
        r"(?:expected\s+delivery(?:\s+date)?|estimated\s+delivery(?:\s+date)?|"
        r"delivery\s+expected|expected\s+by|deliver\s+by|arriving\s+by|"
        r"arriving\s+on|delivery\s+date|eta)(?:\s+(?:by|on))?\s*[:\-]?\s*"
        r"(((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s*)?"
        r"(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?"
        r"|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?"
        r"|\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?|today|tomorrow)"
        r"(?:\s+(?:by|before)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)",
        r"\b(arriving\s+(?:today|tomorrow))\b",
        r"\b(out\s+for\s+delivery\s+today)\b",
    ], text, 60)
    if value:
        value = re.sub(r"^arriving\s+", "", value, flags=re.I)
        return value[:1].upper() + value[1:]
    return None


def _detect_image(html_body: str, item: Optional[str]) -> Optional[str]:
    if not html_body:
        return None
    bad_words = (
        "signature", "sign-off", "signoff", "/sign", "logo", "icon",
        "sprite", "pixel", "spacer", "tracking", "open-tracking", "beacon",
        "1x1", "blank", "favicon", "social", "facebook", "twitter",
        "instagram", "youtube", "banner", "hero", "header", "footer",
        "app-store", "appstore", "google-play", "play-store", "badge",
        "download-app", "download_app", "get-it-on", "unsubscribe",
        "avatar", "profile-pic", "qr-code", "qrcode", "barcode")
    candidates = []
    for tag in re.findall(r"(?is)<img\b[^>]*>", html_body):
        src_m = re.search(r"(?is)\bsrc\s*=\s*[\"']([^\"']+)[\"']", tag)
        if not src_m:
            continue
        src = _html.unescape(src_m.group(1).strip())
        if not src.lower().startswith("https://") or len(src) > 1000:
            continue
        low = src.lower()
        alt_m = re.search(r"(?is)\balt\s*=\s*[\"']([^\"']*)[\"']", tag)
        alt = (alt_m.group(1) if alt_m else "").lower()
        if any(bad in low or bad in alt for bad in bad_words):
            continue
        if low.split("?")[0].endswith(".gif"):
            continue
        def _dim(name):
            m = re.search(rf"(?is)\b{name}\s*=\s*[\"']?(\d+)", tag)
            if not m:
                m = re.search(rf"(?is){name}\s*:\s*(\d+)\s*px", tag)
            return int(m.group(1)) if m else 0
        width, height = _dim("width"), _dim("height")
        # Tiny icons and wide banners/headers are never product photos.
        if (width and width < 60) or (height and height < 60):
            continue
        if width and height and (width / height > 2.2 or height / width > 2.2):
            continue
        # Require real product context in alt text or the URL itself;
        # a random email image (signature, promo art) is not a product.
        score = 0
        if any(word in low or word in alt for word in (
                "product", "item", "catalog", "sku", "/images/i/",
                "media-amazon", "product-image", "item-image")):
            score += 3
        item_words = [w for w in re.split(r"[^a-z0-9]+", (item or "").lower())
                      if len(w) > 2]
        if item_words and sum(1 for w in item_words if w in alt) >= min(2, len(item_words)):
            score += 4
        elif item_words and any(w in alt for w in item_words):
            score += 2
        if width >= 80 and height >= 80:
            score += 1
        if score < 3:
            continue
        candidates.append((score, src))
    if not candidates:
        return None
    candidates.sort(key=lambda pair: pair[0], reverse=True)
    return candidates[0][1]

def parse_email(subject: str = "", body: str = "", sender: str = "",
                html_body: str = "", email_date: Optional[str] = None) -> Optional[dict]:
    text = f"{subject}\n{body}"
    courier = detect_courier(text, sender)
    tracking_id = None
    tracking_labelled = False
    for m in LABELLED.finditer(text):
        cand = m.group(1).strip("-").upper()
        if any(ch.isdigit() for ch in cand):
            tracking_id = cand
            tracking_labelled = True
            break
    if not tracking_id and courier:
        for name, pat in BARE:
            if name == courier:
                m = pat.search(text)
                if m:
                    tracking_id = m.group(1).upper()
                break
    if not tracking_id:
        for name, pat in BARE:
            m = pat.search(text)
            if m:
                tracking_id, courier = m.group(1).upper(), courier or name
                break
    if not tracking_id:
        return None

    item = _detect_item(text, subject)
    if item and tracking_id.upper() in item.upper():
        item = None  # a tracking id is never a product name
    store = _detect_store(text, sender)
    amount, cod_amount = _detect_amounts(text)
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
    return {
        "tracking_id": tracking_id, "tracking_labelled": tracking_labelled,
        "courier": courier or "Other",
        "item": item, "status": detect_status(text),
        "source": sender or courier or "email",
        "store": store,
        "order_id": _detect_order_id(text, tracking_id),
        "seller": _detect_seller(text),
        "quantity": _detect_quantity(text),
        "amount": amount, "cod_amount": cod_amount,
        "expected_delivery": _detect_expected(text),
        "email_subject": (re.sub(r"\s+", " ", subject).strip()[:200] or None),
        "email_date": email_date,
        "product_image_url": _detect_image(html_body, item),
        "cities": cities, "origin_city": origin,
        "destination_city": destination, "current_city": current,
    }
