from __future__ import annotations
from typing import Optional
"""Unified live tracking: ShipTrack -> Trace -> Ship24 -> LastScanned.

Free allowances (as listed by Aniruth; verified on provider pages
2026-12-24, can change):
- Trace API: 200 lookups/month free.
- Ship24: 10 shipments/month or 100 calls/month depending on API plan.
- LastScanned: 3 tracking numbers/day free (resets 00:00 UTC).

Docs facts used:
Trace (https://traceapi.dev/docs):
- Base https://api.traceapi.dev, auth Authorization: Bearer trc_live_...
  (sign up, copy key from dashboard API keys page; env TRACE_API_KEY).
- POST /v1/track {tracking_number, carrier? (override code), postal_code?,
  allow_stale?} -> {tracking_number, carrier:{code,name,type}, status,
  estimated_delivery, events:[{status,description,location,timestamp,
  timestamp_local?}], cached, request_id, last_checked_at}.
- status enum: pending, in_transit, out_for_delivery, customs, delivered,
  exception. No usable events -> 503 (not an invented pending result).
  Monthly quota exhausted -> 402. Carrier codes incl. delhivery, bluedart,
  ekart, dtdc, xpressbees, indiapost (catalog, not a coverage promise).
LastScanned (https://docs.lastscanned.com/tracking):
- GET https://api.lastscanned.com/v1/track/{trackingNumber}[?carrier=slug]
  auth Authorization: Bearer lsk_live_... (free account at
  app.lastscanned.com; docs' env example is LASTSCANNED_KEY, we accept
  LASTSCANNED_API_KEY or LASTSCANNED_KEY).
- -> {carrier, trackingNumber, status, statusDescription, service,
  deliveredAt, destination:{city,state,country}, estimatedDelivery,
  estimatedDeliveryAt, message, events:[{timestamp,localTime,status,
  description,location,code}]}; events newest first.
- status enum: label_created, in_transit, out_for_delivery, delivered,
  exception, returned, unknown. Errors: 404 not_found, 400
  unknown_carrier / postcode_required, 401 unauthorized, 429 daily limit.
Ship24: see ship24.py.

ShipTrack (https://github.com/Aswincloud/shiptrack, MIT; public API,
no key): GET {SHIPTRACK_BASE_URL|https://shiptrack.aswincloud.com}
 /api/carriers -> {carriers:[{id,name}]} (verified live: bluedart,
 shiprocket, delhivery, stcourier, tpc, amazon, ekart, franchexpress,
 akr, shreemaruti, dtdc, indiapost); GET /api/track/{carrier}/{number}
 -> {carrier,trackingNumber,status,estimatedDelivery?,origin?,
 destination?,events:[{timestamp,status,location?,description}],
 fetchedAt} (src/carriers/types.ts); status pending|picked_up|
 in_transit|out_for_delivery|delivered|exception|returned|unknown.
 Only the selected courier is queried (no spraying carriers);
 SHIPTRACK_ENABLED=false disables it.
Keys come ONLY from backend/.env. Order is configurable via
TRACKING_PROVIDERS="shiptrack,trace,ship24,lastscanned" (default);
first configured provider that succeeds wins. HTTP via stdlib urllib;
transports injectable for tests (TRANSPORTS dict / transports arg).
"""
import hashlib, json, os, re, urllib.error, urllib.parse, urllib.request
from .cities import find_cities_in_text, route_points
from . import ship24

TIMEOUT = 30  # hard cap per provider call; cache absorbs repeats.
TRANSPORTS: dict = {}  # tests may set {"trace": fn, "lastscanned": fn}

PROVIDERS = {
    "shiptrack": {"label": "ShipTrack", "env": None,
                  "freeAllowance": "Free, no key (Indian couriers)",
                  "signupUrl": "https://shiptrack.aswincloud.com"},
    "trace": {"label": "Trace API", "env": "TRACE_API_KEY",
              "freeAllowance": "200 lookups/month",
              "signupUrl": "https://traceapi.dev/signup"},
    "ship24": {"label": "Ship24", "env": "SHIP24_API_KEY",
               "freeAllowance": "10 shipments/month or 100 calls/month (by plan)",
               "signupUrl": "https://www.ship24.com"},
    "lastscanned": {"label": "LastScanned", "env": "LASTSCANNED_API_KEY",
                    "freeAllowance": "3 tracking numbers/day",
                    "signupUrl": "https://app.lastscanned.com/login?via=api"},
}
DEFAULT_ORDER = ["shiptrack", "trace", "ship24", "lastscanned"]


class TrackingError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message); self.status = status; self.message = message


def _key(provider: str) -> str:
    if provider == "lastscanned":
        return (os.environ.get("LASTSCANNED_API_KEY", "").strip()
                or os.environ.get("LASTSCANNED_KEY", "").strip())
    return os.environ.get(PROVIDERS[provider]["env"], "").strip()


def configured(provider: str) -> bool:
    if provider == "shiptrack":
        return os.environ.get("SHIPTRACK_ENABLED", "true").strip().lower() \
            not in ("false", "0", "no")
    return bool(_key(provider))


def order() -> list[str]:
    raw = os.environ.get("TRACKING_PROVIDERS", "")
    picked = [p.strip().lower() for p in raw.split(",") if p.strip().lower() in PROVIDERS]
    return picked or list(DEFAULT_ORDER)


def status() -> dict:
    # Internal only — never expose provider names/keys/URLs publicly.
    return {"anyConfigured": any(configured(n) for n in order())}


def _transport(method: str, url: str, headers: dict, body: Optional[bytes]):
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, json.loads(r.read(1_000_000) or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read(65536) or b"{}")
        except Exception:
            return e.code, {}
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise TrackingError(502, "Live tracking is unavailable right now.")


def _err_message(data: dict, fallback: str) -> str:
    if not isinstance(data, dict):
        return fallback
    err = data.get("error")
    if isinstance(err, dict) and err.get("message"):
        return err["message"]
    for k in ("message", "detail"):
        if isinstance(data.get(k), str) and data[k]:
            return data[k]
    errs = data.get("errors") or []
    if errs and isinstance(errs[0], dict) and errs[0].get("message"):
        return errs[0]["message"]
    return fallback


def _events(raw: list, get) -> list[dict]:
    events = []
    for e in raw or []:
        loc = e.get("location") or ""
        cities = find_cities_in_text(loc)
        events.append({
            "status": get(e, "status_text"), "datetime": get(e, "datetime"),
            "location": loc or None,
            "city": cities[0]["name"] if cities else None,
            "lat": cities[0]["lat"] if cities else None,
            "lng": cities[0]["lng"] if cities else None,
            "courierCode": get(e, "courier"), "milestone": get(e, "milestone"),
        })
    return events


def _city_text(value) -> str:
    """Flatten a provider origin/destination field (str or dict) to text."""
    if isinstance(value, dict):
        return " ".join(str(value.get(k) or "") for k in
                        ("city", "name", "address", "state", "country"))
    return str(value or "")


def _finish(base: dict, events: list[dict], destination_text: str = "",
            origin_text: str = "") -> dict:
    """Cities come from the shipping partner only: origin = provider origin
    field or earliest scan city, current = latest scan city, destination =
    provider destination field, else latest city once out for delivery /
    delivered. Events are newest-first."""
    with_city = [e for e in events if e["city"]]
    dest = find_cities_in_text(_city_text(destination_text))
    origin = find_cities_in_text(_city_text(origin_text))
    destination = dest[0]["name"] if dest else None
    if not destination and with_city and base.get("status") in (
            "out_for_delivery", "delivered"):
        destination = with_city[0]["city"]
    return {**base,
            "currentCity": with_city[0]["city"] if with_city else None,
            "originCity": origin[0]["name"] if origin else (
                with_city[-1]["city"] if with_city else None),
            "destinationCity": destination,
            "routePoints": route_points(events, _city_text(origin_text)),
            "events": events}


def _norm_text(value) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip().lower()


def fingerprint(result: dict) -> str:
    """Change-detection fingerprint for hourly refresh.

    Covers exactly what a user would notice: status/milestone, ETA,
    current city, and the latest scan (time + text + location).
    Provider noise (attempts, ordering of older events, casing,
    extra whitespace) does not change it, so an unchanged parcel
    produces no UI update and no notification.
    """
    events = [e for e in (result.get("events") or []) if isinstance(e, dict)]
    latest = {}
    if events:
        dated = [e for e in events if e.get("datetime")]
        # Events are newest-first; max() guards providers that are not.
        latest = max(dated, key=lambda e: str(e.get("datetime"))) \
            if dated else events[0]
    parts = [
        _norm_text(result.get("status")),
        _norm_text(result.get("milestone")),
        _norm_text(result.get("eta")),
        _norm_text(result.get("currentCity")),
        _norm_text(latest.get("datetime")),
        _norm_text(latest.get("status")),
        _norm_text(latest.get("location")),
        _norm_text(latest.get("city")),
    ]
    return hashlib.sha256("\x1f".join(parts).encode()).hexdigest()[:32]


# --- Trace API -------------------------------------------------------------
TRACE_CARRIER_CODES = {  # from traceapi.dev/docs carrier catalog
    "delhivery": "delhivery", "blue dart": "bluedart", "dtdc": "dtdc",
    "ekart": "ekart", "india post": "indiapost", "xpressbees": "xpressbees",
}
TRACE_STATUS = {"pending": "ordered", "in_transit": "shipped",
                "out_for_delivery": "out_for_delivery", "customs": "exception",
                "delivered": "delivered", "exception": "exception"}


def trace_track(tracking_number: str, courier_name: Optional[str] = None,
                transport=None) -> dict:
    key = _key("trace")
    if not key:
        raise TrackingError(503, "Live tracking is unavailable right now.")
    payload: dict = {"tracking_number": tracking_number.strip()}
    code = TRACE_CARRIER_CODES.get((courier_name or "").strip().lower())
    if code:
        payload["carrier"] = code
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    code_http, data = (transport or TRANSPORTS.get("trace") or _transport)(
        "POST", "https://api.traceapi.dev/v1/track", headers,
        json.dumps(payload).encode())
    if code_http >= 400:
        raise TrackingError(code_http if code_http in (400, 401, 402, 403, 404, 422, 429) else 502,
                            "Live tracking is unavailable right now.")
    return normalize_trace(data or {})


def normalize_trace(data: dict) -> dict:
    raw = data.get("events") or []
    # Docs don't promise event order; newest first by timestamp when present.
    raw = sorted(raw, key=lambda e: e.get("timestamp") or e.get("timestamp_local") or "",
                 reverse=True)
    events = _events(raw, lambda e, k: {
        "status_text": e.get("description") or e.get("status"),
        "datetime": e.get("timestamp") or e.get("timestamp_local"),
        "courier": (data.get("carrier") or {}).get("code"),
        "milestone": e.get("status")}[k])
    carrier = data.get("carrier") or {}
    milestone = data.get("status") or (raw[0].get("status") if raw else "pending")
    return _finish({
        "provider": "trace", "trackerId": None,
        "trackingNumber": data.get("tracking_number"),
        "status": TRACE_STATUS.get(milestone, "shipped"), "milestone": milestone,
        "eta": data.get("estimated_delivery"),
        "courier": carrier.get("name") or carrier.get("code"),
    }, events, data.get("destination") or data.get("destination_city") or "",
        data.get("origin") or data.get("origin_city") or "")


# --- LastScanned -----------------------------------------------------------
LASTSCANNED_STATUS = {"label_created": "ordered", "in_transit": "shipped",
                      "out_for_delivery": "out_for_delivery",
                      "delivered": "delivered", "exception": "exception",
                      "returned": "exception"}


def lastscanned_track(tracking_number: str, transport=None) -> dict:
    key = _key("lastscanned")
    if not key:
        raise TrackingError(503, "Live tracking is unavailable right now.")
    # No carrier slug guessed for Indian couriers (unverified); auto-detect.
    tn = urllib.parse.quote(tracking_number.strip(), safe="")
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    code_http, data = (transport or TRANSPORTS.get("lastscanned") or _transport)(
        "GET", f"https://api.lastscanned.com/v1/track/{tn}", headers, None)
    if code_http >= 400:
        raise TrackingError(code_http if code_http in (400, 401, 402, 403, 404, 422, 429) else 502,
                            "Live tracking is unavailable right now.")
    return normalize_lastscanned(data or {})


def normalize_lastscanned(data: dict) -> dict:
    raw = data.get("events") or []  # docs: newest first
    events = _events(raw, lambda e, k: {
        "status_text": e.get("description") or e.get("status"),
        "datetime": e.get("timestamp") or e.get("localTime"),
        "courier": data.get("carrier"), "milestone": e.get("status")}[k])
    milestone = data.get("status") or "unknown"
    dest = data.get("destination") or {}
    return _finish({
        "provider": "lastscanned", "trackerId": None,
        "trackingNumber": data.get("trackingNumber"),
        "status": LASTSCANNED_STATUS.get(
            milestone, "shipped" if events else "ordered"),
        "milestone": milestone,
        "eta": data.get("estimatedDeliveryAt") or data.get("estimatedDelivery"),
        "courier": data.get("carrier"),
        "note": data.get("message") or data.get("statusDescription"),
    }, events, dest, data.get("origin") or "")



# --- ShipTrack (Aswincloud/shiptrack, MIT, public API, no key) -------------
SHIPTRACK_SLUGS = {
    "delhivery": "delhivery", "blue dart": "bluedart", "dtdc": "dtdc",
    "ekart": "ekart", "flipkart": "ekart", "india post": "indiapost",
    "amazon": "amazon", "amazon shipping": "amazon",
    "shiprocket": "shiprocket", "st courier": "stcourier",
    "professional couriers": "tpc", "the professional couriers": "tpc",
    "tpc": "tpc", "franch express": "franchexpress", "akr": "akr",
    "akr express": "akr", "shree maruti": "shreemaruti",
    "shree maruti courier": "shreemaruti",
}
SHIPTRACK_STATUS = {"pending": "ordered", "picked_up": "shipped",
                    "in_transit": "shipped",
                    "out_for_delivery": "out_for_delivery",
                    "delivered": "delivered", "exception": "exception",
                    "returned": "exception"}


def shiptrack_track(tracking_number: str, courier_name: Optional[str] = None,
                    transport=None) -> dict:
    slug = SHIPTRACK_SLUGS.get((courier_name or "").strip().lower())
    if not slug:
        raise TrackingError(422, "Select the courier to fetch live tracking.")
    base = os.environ.get("SHIPTRACK_BASE_URL",
                          "https://shiptrack.aswincloud.com").rstrip("/")
    tn = urllib.parse.quote(tracking_number.strip(), safe="")
    headers = {"Content-Type": "application/json",
               "User-Agent": "Xkargo/1.2.0 (+https://github.com/aniruthramidi/Trackly)"}
    code_http, data = (transport or TRANSPORTS.get("shiptrack") or _transport)(
        "GET", f"{base}/api/track/{slug}/{tn}", headers, None)
    if code_http >= 400:
        raise TrackingError(code_http if code_http in (400, 401, 402, 403, 404, 422, 429) else 502,
                            "Live tracking is unavailable right now.")
    return normalize_shiptrack(data or {}, slug)


def normalize_shiptrack(data: dict, slug: str = "") -> dict:
    raw = sorted(data.get("events") or [],
                 key=lambda e: e.get("timestamp") or "", reverse=True)
    events = _events(raw, lambda e, k: {
        "status_text": e.get("description") or e.get("status"),
        "datetime": e.get("timestamp"),
        "courier": data.get("carrier") or slug,
        "milestone": e.get("status")}[k])
    milestone = data.get("status") or "unknown"
    result = _finish({
        "provider": "shiptrack", "trackerId": None,
        "trackingNumber": data.get("trackingNumber"),
        "status": SHIPTRACK_STATUS.get(
            milestone, "shipped" if events else "ordered"),
        "milestone": milestone, "eta": data.get("estimatedDelivery"),
        "courier": data.get("carrier") or slug,
    }, events, data.get("destination") or "", data.get("origin") or "")
    return result

# --- Unified fallback ------------------------------------------------------
def track(tracking_number: str, courier_code: Optional[str] = None,
          courier_name: Optional[str] = None, provider: Optional[str] = None,
          transports: Optional[dict] = None) -> dict:
    """Try configured providers in order; first real success wins."""
    transports = transports or {}
    names = [provider] if provider in PROVIDERS else order()
    attempts, empty_result, errors = [], None, []
    for name in names:
        if not configured(name):
            attempts.append({"provider": name, "ok": False, "error": "not configured"})
            continue
        try:
            if name == "shiptrack":
                result = shiptrack_track(tracking_number, courier_name,
                                         transports.get("shiptrack"))
            elif name == "trace":
                result = trace_track(tracking_number, courier_name,
                                     transports.get("trace"))
            elif name == "ship24":
                result = {**ship24.track(tracking_number, courier_code, courier_name,
                                         transports.get("ship24")),
                          "provider": "ship24"}
            else:
                result = lastscanned_track(tracking_number,
                                           transports.get("lastscanned"))
        except (TrackingError, ship24.Ship24Error) as e:
            attempts.append({"provider": name, "ok": False, "error": e.message})
            errors.append(e)
            continue
        if not result.get("events"):
            # e.g. Ship24 tracker created but no scans yet: keep as a
            # fallback answer, but let later providers try for real data.
            attempts.append({"provider": name, "ok": False, "error": "no events yet"})
            empty_result = empty_result or result
            continue
        attempts.append({"provider": name, "ok": True})
        return {**result, "attempts": attempts}
    if empty_result is not None:
        return {**empty_result, "attempts": attempts}
    if not errors:
        raise TrackingError(503, "Live tracking is unavailable right now.")
    code = 429 if all(e.status in (402, 429) for e in errors) else \
        errors[-1].status if errors[-1].status in (404, 429) else 502
    raise TrackingError(code, "Live tracking is unavailable right now."
                        if code != 404 else
                        "No tracking found for this ID yet. Check the "
                        "ID and shipping partner.")
