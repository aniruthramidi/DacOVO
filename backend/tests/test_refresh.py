import os, sys, tempfile, time
os.environ.setdefault("PARCELTRACK_DB", tempfile.mktemp(suffix=".db"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from app.main import app
from app import db, tracking

c = TestClient(app)


def _session(sid="refresh-session"):
    db.save_session(sid, {"connected": True, "access_token": "a",
        "refresh_token": "r", "token_expires": time.time() + 3600,
        "email": "user@example.com", "created": time.time(),
        "expires": time.time() + 3600})
    return {"X-Trackly-Session": sid, "X-Trackly-Client": "app"}


def _result(tid, city="Mumbai", status="shipped", eta=None,
            scan="2026-12-24T10:00:00", text="In transit"):
    return {"trackerId": None, "trackingNumber": tid, "status": status,
            "milestone": "in_transit", "eta": eta, "courier": "Delhivery",
            "currentCity": city, "originCity": "Mumbai",
            "destinationCity": None, "routePoints": [],
            "events": [{"status": text, "datetime": scan,
                        "location": f"{city}_Hub", "city": city,
                        "milestone": "in_transit"}]}


def test_fingerprint_stable_and_change_sensitive():
    base = _result("FP12345678")
    same = _result("FP12345678")
    same["events"][0]["location"] = "  mumbai_hub "  # casing/space noise
    assert tracking.fingerprint(base) == tracking.fingerprint(same)
    # Any user-visible change flips it.
    for changed in (
            _result("FP12345678", city="Pune"),
            _result("FP12345678", status="out_for_delivery"),
            _result("FP12345678", eta="2026-12-27"),
            _result("FP12345678", scan="2026-12-24T11:00:00"),
            _result("FP12345678", text="Arrived at facility")):
        assert tracking.fingerprint(changed) != tracking.fingerprint(base)


def test_refresh_batch_only_changed(monkeypatch):
    state = {"city": "Mumbai"}
    calls = []

    def fake(tid, courier_name=None):
        calls.append(tid)
        if tid.startswith("BAD"):
            raise tracking.TrackingError(404, "not found")
        return _result(tid, city=state["city"])

    monkeypatch.setattr(tracking, "track", fake)
    h = _session()
    items = [{"trackingNumber": "BATCH123456", "courier": "Delhivery"},
             {"trackingNumber": "BAD1234567", "courier": "Delhivery"},
             {"trackingNumber": "BATCH123456", "courier": "Delhivery"}]
    # Session required.
    assert c.post("/api/tracking/refresh-batch",
                  json={"items": items}).status_code == 401
    r = c.post("/api/tracking/refresh-batch", headers=h,
               json={"items": items})
    assert r.status_code == 200
    body = r.json()
    assert [x["trackingNumber"] for x in body["changed"]] == ["BATCH123456"]
    assert body["unchanged"] == []
    assert [x["trackingNumber"] for x in body["errors"]] == ["BAD1234567"]
    fp = body["changed"][0]["fingerprint"]
    assert body["changed"][0]["result"]["fingerprint"] == fp
    assert calls.count("BATCH123456") == 1  # deduped + cached

    # Same fingerprint next hour: unchanged, no full result returned.
    items[0]["fingerprint"] = fp
    r2 = c.post("/api/tracking/refresh-batch", headers=h,
                json={"items": items[:1]})
    assert r2.json()["changed"] == []
    assert r2.json()["unchanged"] == ["BATCH123456"]

    # Parcel moved: fingerprint differs -> changed again.
    with db.connection() as conn:
        conn.execute("DELETE FROM tracking_cache")
    state["city"] = "Pune"
    r3 = c.post("/api/tracking/refresh-batch", headers=h,
                json={"items": items[:1]})
    assert [x["trackingNumber"] for x in r3.json()["changed"]] == \
        ["BATCH123456"]
    assert r3.json()["changed"][0]["result"]["currentCity"] == "Pune"


def test_refresh_batch_limits(monkeypatch):
    monkeypatch.setenv("TRACKLY_RATE_LIMITS", "on")
    monkeypatch.setenv("RATE_LIMIT_TRACKING_BATCH", "2")
    with db.connection() as conn:
        conn.execute("DELETE FROM rate_limit_events")
    h = _session("refresh-limit-session")
    monkeypatch.setattr(tracking, "track",
                        lambda tid, courier_name=None: _result(tid))
    payload = {"items": [{"trackingNumber": "LIMIT123456",
                          "courier": "Delhivery"}]}
    codes = [c.post("/api/tracking/refresh-batch", headers=h,
                    json=payload).status_code for _ in range(3)]
    assert codes[-1] == 429
    # Oversized batch rejected by validation.
    big = {"items": [{"trackingNumber": f"BIG{i:07d}"} for i in range(21)]}
    assert c.post("/api/tracking/refresh-batch", headers=h,
                  json=big).status_code in (413, 422, 429)
