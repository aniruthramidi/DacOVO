from __future__ import annotations
from typing import Optional
"""Ship24 Tracking API client (https://docs.ship24.com/).

Docs facts used:
- Base: https://api.ship24.com/public/v1
- Auth: Authorization: Bearer <api_key> (key from dashboard.ship24.com,
  free plan available; never put the key in the app/client code)
- POST /trackers {trackingNumber (required), courierCode: [codes] optional,
  destinationCountryCode optional} -> 201 {data:{tracker:{trackerId,...}}}
  Idempotent for same params.
- GET /trackers/{trackerId}/results -> {data:{trackings:[{tracker, shipment,
  events, statistics}]}}; tracker must be created first.
- GET /trackers/search/{trackingNumber}/results -> same shape, may return
  multiple trackings; 404 tracker_not_found if none.
- GET /couriers -> {data:{couriers:[{courierCode,courierName,website,isPost,
  countryCode,requiredFields,isDeprecated}]}}
- shipment.statusMilestone / event.statusMilestone one of: pending,
  info_received, in_transit, out_for_delivery, failed_attempt,
  available_for_pickup, delivered, exception.
- shipment.delivery.estimatedDeliveryDate; recipient.city;
  event: status, occurrenceDatetime, location, courierCode.
- Errors: {message, errors:[{code,message}], data:null}; 401 invalid key,
  403 quota, 422 no active subscription, 429 too many requests.

Key comes ONLY from env SHIP24_API_KEY (backend/.env). HTTP via stdlib
urllib so no extra runtime dependency; `transport` is injectable for tests.
"""
import json, os, urllib.error, urllib.parse, urllib.request
from .cities import find_cities_in_text, route_points

BASE = "https://api.ship24.com/public/v1"
TIMEOUT = 20

# Trackly courier label -> Ship24 courierCode hint. Only well-known codes;
# unknown couriers omit courierCode and Ship24 auto-detects.
COURIER_CODES = {
    "delhivery": "delhivery", "blue dart": "blue-dart", "dtdc": "dtdc",
    "ekart": "ekart", "india post": "india-post", "xpressbees": "xpressbees",
    "shadowfax": "shadowfax",
}

MILESTONE_STATUS = {
    "pending": "ordered", "info_received": "ordered",
    "in_transit": "shipped", "out_for_delivery": "out_for_delivery",
    "available_for_pickup": "out_for_delivery",
    "failed_attempt": "exception", "exception": "exception",
    "delivered": "delivered",
}


class Ship24Error(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message); self.status = status; self.message = message


def configured() -> bool:
    return bool(os.environ.get("SHIP24_API_KEY", "").strip())


def status() -> dict:
    ok = configured()
    return {"configured": ok, "provider": "ship24",
            "reason": None if ok else
            "Add SHIP24_API_KEY to backend/.env (free plan at ship24.com, "
            "key in dashboard.ship24.com/integrations/api-keys)"}


def _transport(method: str, url: str, headers: dict, body: Optional[bytes]):
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except Exception:
            return e.code, {}
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise Ship24Error(502, f"Ship24 unreachable: {e.reason if hasattr(e,'reason') else e}")


def _call(method: str, path: str, payload: Optional[dict] = None, transport=None):
    key = os.environ.get("SHIP24_API_KEY", "").strip()
    if not key:
        raise Ship24Error(503, status()["reason"])
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    body = json.dumps(payload).encode() if payload is not None else None
    code, data = (transport or _transport)(method, BASE + path, headers, body)
    if code >= 400:
        msg = (data or {}).get("message") or f"Ship24 error {code}"
        errs = (data or {}).get("errors") or []
        if errs and errs[0].get("message"):
            msg = errs[0]["message"]
        # Pass through meaningful codes; quota/no-plan -> 403/422 kept.
        raise Ship24Error(code if code in (400, 401, 403, 404, 409, 422, 429) else 502, msg)
    return data or {}


def create_tracker(tracking_number: str, courier_code: Optional[str] = None,
                   courier_name: Optional[str] = None, transport=None) -> dict:
    payload: dict = {"trackingNumber": tracking_number.strip(),
                     "destinationCountryCode": "IN"}
    code = courier_code or COURIER_CODES.get((courier_name or "").strip().lower())
    if code:
        payload["courierCode"] = [code]
    if courier_name:
        payload["courierName"] = courier_name
    data = _call("POST", "/trackers", payload, transport)
    return (data.get("data") or {}).get("tracker") or {}


def get_results_by_tracker(tracker_id: str, transport=None) -> dict:
    data = _call("GET", f"/trackers/{urllib.parse.quote(tracker_id, safe='')}/results",
                 transport=transport)
    return _normalize_first(data)


def get_results_by_number(tracking_number: str, transport=None) -> dict:
    tn = urllib.parse.quote(tracking_number.strip(), safe="")
    data = _call("GET", f"/trackers/search/{tn}/results", transport=transport)
    return _normalize_first(data)


def list_couriers(transport=None) -> list[dict]:
    data = _call("GET", "/couriers", transport=transport)
    return [{"courierCode": c.get("courierCode"), "courierName": c.get("courierName"),
             "countryCode": c.get("countryCode"), "isPost": c.get("isPost"),
             "website": c.get("website")}
            for c in (data.get("data") or {}).get("couriers") or []]


def track(tracking_number: str, courier_code: Optional[str] = None,
          courier_name: Optional[str] = None, transport=None) -> dict:
    """Create tracker (idempotent) then fetch its results."""
    tracker = create_tracker(tracking_number, courier_code, courier_name, transport)
    if tracker.get("trackerId"):
        result = get_results_by_tracker(tracker["trackerId"], transport)
    else:
        result = get_results_by_number(tracking_number, transport)
    result.setdefault("trackerId", tracker.get("trackerId"))
    return result


def _normalize_first(data: dict) -> dict:
    trackings = (data.get("data") or {}).get("trackings") or []
    if not trackings:
        return {"status": "ordered", "milestone": "pending", "events": [],
                "eta": None, "courier": None, "currentCity": None,
                "destinationCity": None, "originCity": None, "trackerId": None,
                "routePoints": [],
                "note": "Ship24 has no events yet for this parcel."}
    return normalize(trackings[0])


def normalize(tracking: dict) -> dict:
    shipment = tracking.get("shipment") or {}
    tracker = tracking.get("tracker") or {}
    raw_events = tracking.get("events") or []  # docs: newest first
    milestone = shipment.get("statusMilestone") or (
        raw_events[0].get("statusMilestone") if raw_events else "pending")
    events = []
    for e in raw_events:
        loc = e.get("location") or ""
        cities = find_cities_in_text(loc)
        events.append({
            "status": e.get("status"), "datetime": e.get("occurrenceDatetime"),
            "location": loc or None,
            "city": cities[0]["name"] if cities else None,
            "lat": cities[0]["lat"] if cities else None,
            "lng": cities[0]["lng"] if cities else None,
            "courierCode": e.get("courierCode"),
            "milestone": e.get("statusMilestone"),
        })
    # Current city = newest event with a known city; origin = oldest such.
    with_city = [e for e in events if e["city"]]
    recipient = shipment.get("recipient") or {}
    delivery = shipment.get("delivery") or {}
    dest_cities = find_cities_in_text(" ".join(str(x or "") for x in (
        recipient.get("city"), recipient.get("address"),
        delivery.get("city"), delivery.get("address"))))
    sender = shipment.get("sender") or {}
    origin_cities = find_cities_in_text(" ".join(str(x or "") for x in (
        sender.get("city"), sender.get("address"),
        shipment.get("originCity"), shipment.get("origin"))))
    courier_codes = tracker.get("courierCode") or []
    courier = (raw_events[0].get("courierCode") if raw_events else None) \
        or (courier_codes[0] if courier_codes else None)
    return {
        "trackerId": tracker.get("trackerId"),
        "trackingNumber": tracker.get("trackingNumber"),
        "status": MILESTONE_STATUS.get(milestone, "shipped"),
        "milestone": milestone,
        "statusCode": shipment.get("statusCode"),
        "eta": delivery.get("estimatedDeliveryDate"),
        "courier": courier,
        "originCountryCode": shipment.get("originCountryCode"),
        "destinationCountryCode": shipment.get("destinationCountryCode"),
        "currentCity": with_city[0]["city"] if with_city else None,
        "originCity": origin_cities[0]["name"] if origin_cities else (
            with_city[-1]["city"] if with_city else None),
        "destinationCity": dest_cities[0]["name"] if dest_cities else (
            with_city[0]["city"] if with_city and milestone in (
                "out_for_delivery", "delivered") else None),
        "routePoints": route_points(events, " ".join(str(x or "") for x in (
            sender.get("city"), sender.get("address"),
            shipment.get("originCity"), shipment.get("origin")))),
        "events": events,
    }
