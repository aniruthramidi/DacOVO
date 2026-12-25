from __future__ import annotations
"""Shiprocket live courier serviceability/rates.

Auth: POST /v1/external/auth/login with API-user email/password from
SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD (Vercel env only), token cached
in-process until near expiry. Rates: GET
/v1/external/courier/serviceability/?pickup_postcode=&delivery_postcode=
&weight=&cod= (+ optional length/breadth/height). Any auth/network/
empty failure raises ShiprocketError; callers fall back to the local
estimate and must label it as an estimate, never as live.
"""
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://apiv2.shiprocket.in/v1/external"
TIMEOUT = 20
_lock = threading.Lock()
_token = {"value": "", "expires": 0.0}
TRANSPORT = None  # tests may set fn(method,url,headers,body)->(code,data)


class ShiprocketError(Exception):
    pass


def configured() -> bool:
    return bool(os.environ.get("SHIPROCKET_EMAIL", "").strip()
                and os.environ.get("SHIPROCKET_PASSWORD", "").strip())


def _transport(method, url, headers, body):
    if TRANSPORT is not None:
        return TRANSPORT(method, url, headers, body)
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Content-Type": "application/json", "Accept": "application/json",
        "User-Agent": "Dacovo/1.3.0", **headers})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "{}")
        except Exception:
            return e.code, {}
    except Exception as e:
        raise ShiprocketError("unreachable") from e


def _login(force=False):
    with _lock:
        if not force and _token["value"] and time.time() < _token["expires"]:
            return _token["value"]
        if not configured():
            raise ShiprocketError("not configured")
        code, data = _transport("POST", BASE + "/auth/login", {}, {
            "email": os.environ["SHIPROCKET_EMAIL"].strip(),
            "password": os.environ["SHIPROCKET_PASSWORD"].strip()})
        token = (data or {}).get("token") if isinstance(data, dict) else None
        if code != 200 or not token:
            _token.update(value="", expires=0.0)
            raise ShiprocketError("auth failed")
        # Shiprocket tokens last ~10 days; refresh daily to be safe.
        _token.update(value=str(token), expires=time.time() + 24 * 3600)
        return _token["value"]


def _days(value):
    nums = [int(x) for x in re.findall(r"\d+", str(value or ""))]
    if not nums:
        return None, None
    return nums[0], nums[-1]


def normalize(data, cod=False):
    rows = []
    companies = []
    if isinstance(data, dict):
        inner = data.get("data") if isinstance(data.get("data"), dict) else data
        companies = inner.get("available_courier_companies") or []
    for c in companies:
        if not isinstance(c, dict) or c.get("blocked"):
            continue
        try:
            rate = float(c.get("rate") or c.get("freight_charge") or 0)
        except (TypeError, ValueError):
            continue
        name = str(c.get("courier_name") or "").strip()
        if not name or rate <= 0:
            continue
        low, high = _days(c.get("estimated_delivery_days"))
        if low is None:
            try:
                low = high = max(1, round(float(c.get("etd_hours")) / 24))
            except (TypeError, ValueError):
                low, high = 2, 5
        price = int(round(rate))
        row = {"courier": name, "priceLow": price, "priceHigh": price,
               "daysLow": low, "daysHigh": max(low, high),
               "cheapest": False, "fastest": False, "live": True,
               "serviceable": True,
               "cod": bool(c.get("cod")) if "cod" in c else bool(cod)}
        if c.get("rating") is not None:
            try:
                row["rating"] = float(c["rating"])
            except (TypeError, ValueError):
                pass
        if c.get("etd"):
            row["etd"] = str(c["etd"])[:40]
        rows.append(row)
    if not rows:
        raise ShiprocketError("no serviceable couriers")
    rows.sort(key=lambda r: r["priceLow"])
    min(rows, key=lambda r: r["priceLow"])["cheapest"] = True
    min(rows, key=lambda r: (r["daysLow"], r["priceLow"]))["fastest"] = True
    return rows


def serviceability(pickup, delivery, weight_kg, cod=False,
                   length_cm=None, width_cm=None, height_cm=None):
    params = {"pickup_postcode": pickup, "delivery_postcode": delivery,
              "weight": max(0.1, float(weight_kg)), "cod": 1 if cod else 0}
    if length_cm and width_cm and height_cm:
        params.update(length=length_cm, breadth=width_cm, height=height_cm)
    url = BASE + "/courier/serviceability/?" + urllib.parse.urlencode(params)
    for attempt in (False, True):  # one retry with fresh token on 401
        code, data = _transport("GET", url,
                                {"Authorization": "Bearer " + _login(attempt)},
                                None)
        if code == 401 and not attempt:
            continue
        if code != 200:
            raise ShiprocketError("serviceability failed")
        return normalize(data, cod)
    raise ShiprocketError("auth failed")
