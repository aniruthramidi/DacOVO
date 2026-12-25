from __future__ import annotations
"""Live Shiprocket rates when configured + transparent local estimate fallback.

Distance-zone pricing: base price for first 500 g + per-500 g slab,
volumetric weight (LxWxH/5000), parcel-type multiplier and COD fee.
Ranges are +/-15% to signal this is an estimate, never a booking price.
"""
import math
import re

from . import shiprocket
from .cities import find_cities_in_text

# name, base500, per500, cod_fee, speed_factor (lower = faster)
COURIERS = [
    ("Delhivery", 55, 32, 40, 1.0),
    ("Blue Dart", 95, 55, 60, 0.7),
    ("DTDC", 60, 35, 45, 1.1),
    ("Ekart", 50, 30, 40, 1.0),
    ("India Post", 40, 22, 30, 1.5),
    ("Xpressbees", 52, 31, 40, 1.05),
    ("Shadowfax", 58, 34, 45, 0.9),
]
TYPE_MULT = {"document": 0.8, "standard": 1.0, "fragile": 1.15}
# Approx centre per pincode first digit (India postal zones).
PIN_ZONE = {
    "1": (28.6, 77.2), "2": (26.8, 80.9), "3": (23.0, 72.6),
    "4": (19.1, 72.9), "5": (17.4, 78.5), "6": (13.1, 80.3),
    "7": (22.6, 88.4), "8": (25.6, 85.1), "9": (30.7, 76.8),
}


def _resolve(place):
    text = (place or "").strip()
    if re.fullmatch(r"[1-9]\d{5}", text):
        lat, lng = PIN_ZONE[text[0]]
        return {"label": text, "lat": lat, "lng": lng, "pincode": text}
    hits = find_cities_in_text(text)
    city = hits[0] if hits else None
    if city:
        return {"label": city["name"], "lat": city["lat"], "lng": city["lng"]}
    return None


def _distance_km(a, b):
    rad = math.radians
    h = (math.sin(rad(b["lat"] - a["lat"]) / 2) ** 2
         + math.cos(rad(a["lat"])) * math.cos(rad(b["lat"]))
         * math.sin(rad(b["lng"] - a["lng"]) / 2) ** 2)
    return round(2 * 6371 * math.asin(math.sqrt(h)))


def _zone(km):
    if km < 80:
        return "Local", 0.75, 1
    if km < 500:
        return "Regional", 1.0, 2
    if km < 1200:
        return "National", 1.35, 3
    return "Long distance", 1.7, 4


def estimate(origin, destination, weight_kg, length_cm=None, width_cm=None,
             height_cm=None, parcel_type="standard", cod=False):
    a, b = _resolve(origin), _resolve(destination)
    if not a or not b:
        raise ValueError("Enter a valid pincode or city for both places.")
    volumetric0 = (length_cm * width_cm * height_cm / 5000.0
                   if length_cm and width_cm and height_cm else 0.0)
    chargeable0 = max(weight_kg, volumetric0)
    if a.get("pincode") and b.get("pincode") and shiprocket.configured():
        try:
            live = shiprocket.serviceability(
                a["pincode"], b["pincode"], chargeable0, cod,
                length_cm, width_cm, height_cm)
            km0 = _distance_km(a, b)
            return {"origin": a["label"], "destination": b["label"],
                    "distanceKm": km0, "zone": _zone(km0)[0],
                    "chargeableWeightKg": round(chargeable0, 2),
                    "volumetricWeightKg": round(volumetric0, 2),
                    "results": live, "source": "live",
                    "note": "Live Shiprocket rates for these pincodes. "
                            "Final booking price can change with exact "
                            "pickup, dimensions and declared value."}
        except Exception:
            pass  # honest fallback below, labelled estimate
    volumetric = 0.0
    if length_cm and width_cm and height_cm:
        volumetric = length_cm * width_cm * height_cm / 5000.0
    chargeable = max(weight_kg, volumetric)
    slabs = max(1, math.ceil(chargeable / 0.5))
    km = _distance_km(a, b)
    zone, zone_mult, base_days = _zone(km)
    mult = TYPE_MULT.get(parcel_type, 1.0)
    results = []
    for name, base, per, cod_fee, speed in COURIERS:
        price = (base + per * (slabs - 1)) * zone_mult * mult
        if cod:
            price += cod_fee
        low = max(20, round(price * 0.85 / 5) * 5)
        high = max(low + 10, round(price * 1.15 / 5) * 5)
        days_low = max(1, round(base_days * speed))
        results.append({
            "courier": name, "priceLow": low, "priceHigh": high,
            "daysLow": days_low, "daysHigh": days_low + 2,
        })
    cheapest = min(results, key=lambda r: r["priceLow"])
    fastest = min(results, key=lambda r: (r["daysLow"], r["priceLow"]))
    for r in results:
        r["cheapest"] = r is cheapest
        r["fastest"] = r is fastest
    results.sort(key=lambda r: r["priceLow"])
    return {
        "origin": a["label"], "destination": b["label"],
        "distanceKm": km, "zone": zone,
        "chargeableWeightKg": round(slabs * 0.5, 1),
        "volumetricWeightKg": round(volumetric, 2),
        "results": results, "source": "estimate",
        "note": "Estimate only — not a live courier quote. Final price "
                "depends on exact pincode, pickup and courier slab rules.",
    }
