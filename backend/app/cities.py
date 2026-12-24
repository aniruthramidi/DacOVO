from __future__ import annotations
"""Major Indian cities with coordinates + search (mirrors src/lib/cities.ts)."""

import re

CITIES = [
    {"name": "Delhi", "state": "Delhi", "lat": 28.6139, "lng": 77.209},
    {"name": "Mumbai", "state": "Maharashtra", "lat": 19.076, "lng": 72.8777},
    {"name": "Bengaluru", "state": "Karnataka", "lat": 12.9716, "lng": 77.5946},
    {"name": "Chennai", "state": "Tamil Nadu", "lat": 13.0827, "lng": 80.2707},
    {"name": "Hyderabad", "state": "Telangana", "lat": 17.385, "lng": 78.4867},
    {"name": "Kolkata", "state": "West Bengal", "lat": 22.5726, "lng": 88.3639},
    {"name": "Pune", "state": "Maharashtra", "lat": 18.5204, "lng": 73.8567},
    {"name": "Ahmedabad", "state": "Gujarat", "lat": 23.0225, "lng": 72.5714},
    {"name": "Jaipur", "state": "Rajasthan", "lat": 26.9124, "lng": 75.7873},
    {"name": "Lucknow", "state": "Uttar Pradesh", "lat": 26.8467, "lng": 80.9462},
    {"name": "Kochi", "state": "Kerala", "lat": 9.9312, "lng": 76.2673},
    {"name": "Coimbatore", "state": "Tamil Nadu", "lat": 11.0168, "lng": 76.9558},
    {"name": "Indore", "state": "Madhya Pradesh", "lat": 22.7196, "lng": 75.8577},
    {"name": "Surat", "state": "Gujarat", "lat": 21.1702, "lng": 72.8311},
    {"name": "Nagpur", "state": "Maharashtra", "lat": 21.1458, "lng": 79.0882},
    {"name": "Patna", "state": "Bihar", "lat": 25.5941, "lng": 85.1376},
    {"name": "Bhopal", "state": "Madhya Pradesh", "lat": 23.2599, "lng": 77.4126},
    {"name": "Visakhapatnam", "state": "Andhra Pradesh", "lat": 17.6868, "lng": 83.2185},
    {"name": "Chandigarh", "state": "Chandigarh", "lat": 30.7333, "lng": 76.7794},
    {"name": "Guwahati", "state": "Assam", "lat": 26.1445, "lng": 91.7362},
    {"name": "Bhubaneswar", "state": "Odisha", "lat": 20.2961, "lng": 85.8245},
    {"name": "Thiruvananthapuram", "state": "Kerala", "lat": 8.5241, "lng": 76.9366},
    {"name": "Madurai", "state": "Tamil Nadu", "lat": 9.9252, "lng": 78.1198},
    {"name": "Mysuru", "state": "Karnataka", "lat": 12.2958, "lng": 76.6394},
    {"name": "Vijayawada", "state": "Andhra Pradesh", "lat": 16.5062, "lng": 80.648},
    {"name": "Kanpur", "state": "Uttar Pradesh", "lat": 26.4499, "lng": 80.3319},
    {"name": "Vadodara", "state": "Gujarat", "lat": 22.3072, "lng": 73.1812},
    {"name": "Rajkot", "state": "Gujarat", "lat": 22.3039, "lng": 70.8022},
    {"name": "Nashik", "state": "Maharashtra", "lat": 19.9975, "lng": 73.7898},
    {"name": "Agra", "state": "Uttar Pradesh", "lat": 27.1767, "lng": 78.0081},
    {"name": "Varanasi", "state": "Uttar Pradesh", "lat": 25.3176, "lng": 82.9739},
    {"name": "Ludhiana", "state": "Punjab", "lat": 30.901, "lng": 75.8573},
    {"name": "Amritsar", "state": "Punjab", "lat": 31.634, "lng": 74.8723},
    {"name": "Dehradun", "state": "Uttarakhand", "lat": 30.3165, "lng": 78.0322},
    {"name": "Ranchi", "state": "Jharkhand", "lat": 23.3441, "lng": 85.3096},
    {"name": "Raipur", "state": "Chhattisgarh", "lat": 21.2514, "lng": 81.6296},
    {"name": "Gurugram", "state": "Haryana", "lat": 28.4595, "lng": 77.0266},
    {"name": "Noida", "state": "Uttar Pradesh", "lat": 28.5355, "lng": 77.391},
    {"name": "Mangaluru", "state": "Karnataka", "lat": 12.9141, "lng": 74.856},
    {"name": "Hubballi", "state": "Karnataka", "lat": 15.3647, "lng": 75.124},
]

ALIASES = {"bangalore": "Bengaluru", "bombay": "Mumbai", "madras": "Chennai",
           "calcutta": "Kolkata", "new delhi": "Delhi", "vizag": "Visakhapatnam",
           "trivandrum": "Thiruvananthapuram", "cochin": "Kochi", "mysore": "Mysuru",
           "gurgaon": "Gurugram", "mangalore": "Mangaluru",
           # Courier facility / suburb names -> their city.
           "navi mumbai": "Mumbai", "nerul": "Mumbai", "vashi": "Mumbai",
           "belapur": "Mumbai", "kharghar": "Mumbai", "panvel": "Mumbai",
           "thane": "Mumbai", "andheri": "Mumbai", "bandra": "Mumbai",
           "borivali": "Mumbai", "dadar": "Mumbai", "kurla": "Mumbai",
           "powai": "Mumbai", "bhiwandi": "Mumbai", "kalyan": "Mumbai",
           "whitefield": "Bengaluru", "electronic city": "Bengaluru",
           "hinjewadi": "Pune", "wakad": "Pune", "pimpri": "Pune",
           "salt lake": "Kolkata", "anna nagar": "Chennai",
           "velachery": "Chennai", "gachibowli": "Hyderabad",
           "hitech city": "Hyderabad", "secunderabad": "Hyderabad",
           "greater noida": "Noida", "faridabad": "Delhi",
           "ghaziabad": "Delhi"}

def search_cities(q: str = "", limit: int = 20) -> list[dict]:
    q = q.strip().lower()
    if not q:
        return CITIES[:limit]
    hits = [c for c in CITIES if q in c["name"].lower() or q in c["state"].lower()
            or any(q in a and n == c["name"] for a, n in ALIASES.items())]
    return hits[:limit]

def _normalize_location(text: str) -> str:
    """Courier facility strings look like 'Mumbai_Nerul_C (Maharashtra)',
    'BLR-HUB/DC', 'Chennai, Tamil Nadu'. Underscores are word characters,
    so \\bMumbai\\b never matches Mumbai_Nerul_C — split on every
    separator first, then match whole tokens/phrases. Facility suffixes
    (C, HUB, DC, sort centre…) are simply unmatched tokens."""
    return re.sub(r"[^a-z]+", " ", (text or "").lower()).strip()


def find_cities_in_text(text: str) -> list[dict]:
    """Cities mentioned in text, in order of first appearance."""
    low = " " + _normalize_location(text) + " "
    found = []
    for c in CITIES:
        names = [c["name"].lower()] + [a for a, n in ALIASES.items() if n == c["name"]]
        hits = [low.find(" " + n + " ") for n in names]
        hits = [h for h in hits if h >= 0]
        if hits:
            found.append((min(hits), c))
    return [c for _, c in sorted(found, key=lambda x: x[0])]

def route_points(events: list, origin_text: str = "") -> list[dict]:
    """Chronological map journey: shipment creation/first scan -> every
    scan city -> current city. Consecutive scans in the same city are
    deduped; the final point carries the latest scan's status/time."""
    with_city = [e for e in events or [] if e.get("city")
                 and e.get("lat") is not None and e.get("lng") is not None]
    # Events arrive newest-first; sort oldest-first when timestamps exist.
    if any(e.get("datetime") for e in with_city):
        with_city = sorted(with_city, key=lambda e: e.get("datetime") or "")
    else:
        with_city = list(reversed(with_city))
    points: list[dict] = []
    for e in with_city:
        if points and points[-1]["city"] == e["city"]:
            continue
        points.append({"city": e["city"], "lat": e["lat"], "lng": e["lng"],
                       "status": e.get("status"), "datetime": e.get("datetime"),
                       "location": e.get("location"),
                       "milestone": e.get("milestone")})
    if points and with_city and points[-1]["city"] == with_city[-1]["city"]:
        last = with_city[-1]
        points[-1].update({"status": last.get("status"),
                           "datetime": last.get("datetime"),
                           "location": last.get("location"),
                           "milestone": last.get("milestone")})
    # Provider origin (where the shipment was created) starts the journey
    # when it differs from the first scan city.
    origin = find_cities_in_text(origin_text or "")
    if origin and (not points or points[0]["city"] != origin[0]["name"]):
        points.insert(0, {"city": origin[0]["name"], "lat": origin[0]["lat"],
                          "lng": origin[0]["lng"], "status": "Shipment created",
                          "datetime": None, "location": origin_text or None,
                          "milestone": "info_received"})
    return points
