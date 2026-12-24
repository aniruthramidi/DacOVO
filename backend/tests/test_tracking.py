import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pytest
from fastapi.testclient import TestClient
from app import ship24, tracking
from app.main import app

c = TestClient(app)
TRACE_OK = {"tracking_number": "2821234567890",
            "carrier": {"code": "delhivery", "name": "Delhivery", "type": "domestic"},
            "status": "in_transit", "estimated_delivery": "2026-12-26",
            "events": [
                {"status": "in_transit", "description": "Arrived at hub",
                 "location": "Bengaluru Hub", "timestamp": "2026-12-24T20:00:00.000Z"},
                {"status": "out_for_delivery", "description": "Out for delivery",
                 "location": "Chennai, Tamil Nadu", "timestamp": "2026-12-25T09:00:00.000Z"}],
            "cached": False, "request_id": "req_1"}
LAST_OK = {"carrier": "delhivery", "trackingNumber": "2821234567890",
           "status": "out_for_delivery", "statusDescription": "Out for delivery",
           "destination": {"city": "Chennai", "state": "TN", "country": "IN"},
           "estimatedDelivery": "2026-12-25", "estimatedDeliveryAt": None,
           "events": [
               {"timestamp": "2026-12-25T03:30:00Z", "localTime": "2026-12-25T09:00:00",
                "status": "out_for_delivery", "description": "Out for delivery",
                "location": "Chennai, TN", "code": None},
               {"timestamp": "2026-12-24T14:30:00Z", "localTime": "2026-12-24T20:00:00",
                "status": "in_transit", "description": "Arrived at hub",
                "location": "Bengaluru", "code": None}]}


@pytest.fixture(autouse=True)
def no_keys(monkeypatch):
    for k in ("TRACE_API_KEY", "SHIP24_API_KEY", "LASTSCANNED_API_KEY",
              "LASTSCANNED_KEY", "TRACKING_PROVIDERS", "SHIPTRACK_ENABLED",
              "SHIPTRACK_BASE_URL"):
        monkeypatch.delenv(k, raising=False)
    tracking.TRANSPORTS.clear()
    yield
    tracking.TRANSPORTS.clear()


def test_trace_normalizes_and_sorts_newest_first(monkeypatch):
    monkeypatch.setenv("TRACE_API_KEY", "trc_test")
    calls = []
    def t(method, url, headers, body):
        calls.append((method, url, headers, json.loads(body)))
        return 200, TRACE_OK
    r = tracking.trace_track("2821234567890", "Blue Dart", transport=t)
    assert calls[0][0] == "POST" and calls[0][1] == "https://api.traceapi.dev/v1/track"
    assert calls[0][2]["Authorization"] == "Bearer trc_test"
    assert calls[0][3] == {"tracking_number": "2821234567890", "carrier": "bluedart"}
    assert r["provider"] == "trace" and r["status"] == "shipped"
    assert r["eta"] == "2026-12-26" and r["courier"] == "Delhivery"
    assert r["currentCity"] == "Chennai" and r["originCity"] == "Bengaluru"
    assert r["events"][0]["status"] == "Out for delivery"


def test_trace_quota_402(monkeypatch):
    monkeypatch.setenv("TRACE_API_KEY", "trc_test")
    with pytest.raises(tracking.TrackingError) as e:
        tracking.trace_track("2821234567890",
                             transport=lambda *a: (402, {"message": "monthly_quota_exceeded"}))
    assert e.value.status == 402


def test_lastscanned_normalizes(monkeypatch):
    monkeypatch.setenv("LASTSCANNED_API_KEY", "lsk_test")
    calls = []
    def t(method, url, headers, body):
        calls.append((method, url, headers))
        return 200, LAST_OK
    r = tracking.lastscanned_track("2821234567890", transport=t)
    assert calls[0][0] == "GET"
    assert calls[0][1] == "https://api.lastscanned.com/v1/track/2821234567890"
    assert calls[0][2]["Authorization"] == "Bearer lsk_test"
    assert r["provider"] == "lastscanned" and r["status"] == "out_for_delivery"
    assert r["eta"] == "2026-12-25" and r["destinationCity"] == "Chennai"
    assert r["currentCity"] == "Chennai" and r["originCity"] == "Bengaluru"


def test_lastscanned_alias_env_and_429(monkeypatch):
    monkeypatch.setenv("LASTSCANNED_KEY", "lsk_alias")  # docs' env name
    assert tracking.configured("lastscanned")
    with pytest.raises(tracking.TrackingError) as e:
        tracking.lastscanned_track(
            "2821234567890",
            transport=lambda *a: (429, {"error": {"code": "rate_limited",
                                                  "message": "daily limit"}}))
    assert e.value.status == 429 and "daily" in e.value.message


def test_fallback_trace_fails_ship24_wins(monkeypatch):
    monkeypatch.setenv("TRACE_API_KEY", "trc_test")
    monkeypatch.setenv("SHIP24_API_KEY", "s24_test")
    monkeypatch.setenv("LASTSCANNED_API_KEY", "lsk_test")
    from test_ship24 import fake_transport
    r = tracking.track("2821234567890", courier_name="Delhivery", transports={
        "shiptrack": lambda *a: (404, {"message": "not_found"}),
        "trace": lambda *a: (503, {"message": "no usable events"}),
        "ship24": fake_transport([]),
        "lastscanned": lambda *a: pytest.fail("must not reach lastscanned")})
    assert r["provider"] == "ship24" and r["status"] == "out_for_delivery"
    assert [a["provider"] for a in r["attempts"]] == ["shiptrack", "trace", "ship24"]


def test_fallback_to_lastscanned_and_order_env(monkeypatch):
    monkeypatch.setenv("LASTSCANNED_API_KEY", "lsk_test")
    r = tracking.track("2821234567890",
                       transports={"lastscanned": lambda *a: (200, LAST_OK)})
    assert r["provider"] == "lastscanned"  # trace/ship24 skipped: no keys
    monkeypatch.setenv("TRACKING_PROVIDERS", "lastscanned,trace")
    assert tracking.order() == ["lastscanned", "trace"]
    assert [p["provider"] for p in tracking.status()["providers"]] == \
        ["lastscanned", "trace"]


def test_none_configured_503_and_status(monkeypatch):
    monkeypatch.setenv("SHIPTRACK_ENABLED", "false")
    st = tracking.status()
    assert st["anyConfigured"] is False
    assert {p["provider"]: p["freeAllowance"] for p in st["providers"]} == {
        "shiptrack": "Free, no key (Indian couriers)",
        "trace": "200 lookups/month",
        "ship24": "10 shipments/month or 100 calls/month (by plan)",
        "lastscanned": "3 tracking numbers/day"}
    r = c.post("/api/tracking/track", json={"trackingNumber": "2821234567890"})
    assert r.status_code == 503 and "unavailable" in r.json()["detail"]
    assert c.get("/api/tracking/status").json()["anyConfigured"] is False
    assert c.get("/api/health").json()["tracking"]["anyConfigured"] is False


def test_routes_unified_and_ship24_still_works(monkeypatch):
    monkeypatch.setenv("TRACE_API_KEY", "trc_test")
    monkeypatch.setenv("SHIP24_API_KEY", "s24_test")
    tracking.TRANSPORTS["shiptrack"] = lambda *a: (404, {"message": "not_found"})
    tracking.TRANSPORTS["trace"] = lambda *a: (200, TRACE_OK)
    from test_ship24 import fake_transport
    monkeypatch.setattr(ship24, "_transport", fake_transport([]))
    r = c.post("/api/tracking/track", json={"trackingNumber": "2821234567890",
                                            "courier": "Delhivery"})
    assert r.status_code == 200 and r.json()["provider"] == "trace"
    r = c.get("/api/tracking/track/2821234567890")
    assert r.status_code == 200 and r.json()["currentCity"] == "Chennai"
    # forced provider + legacy route unchanged
    r = c.post("/api/tracking/track", json={"trackingNumber": "2821234567890",
                                            "provider": "ship24"})
    assert r.json()["provider"] == "ship24"
    assert c.post("/api/ship24/track",
                  json={"trackingNumber": "2821234567890"}).status_code == 200
    st = c.get("/api/tracking/status").json()
    assert st["anyConfigured"] is True
    assert [p["configured"] for p in st["providers"]] == [True, True, True, False]


SHIPTRACK_OK = {"carrier": "delhivery", "trackingNumber": "2821234567890",
                "status": "out_for_delivery", "estimatedDelivery": "2026-12-25",
                "origin": "Bengaluru", "destination": "Chennai",
                "events": [
                    {"timestamp": "2026-12-24T20:00:00+05:30", "status": "in_transit",
                     "location": "Bengaluru Hub", "description": "Arrived at hub"},
                    {"timestamp": "2026-12-25T09:00:00+05:30",
                     "status": "out_for_delivery", "location": "Chennai",
                     "description": "Out for delivery"}],
                "fetchedAt": "2026-12-25T09:05:00Z"}


def test_shiptrack_no_key_first_and_normalizes():
    calls = []
    def t(method, url, headers, body):
        calls.append((method, url, headers))
        return 200, SHIPTRACK_OK
    r = tracking.track("2821234567890", courier_name="Delhivery",
                       transports={"shiptrack": t})
    assert calls[0][0] == "GET"
    assert calls[0][1] == ("https://shiptrack.aswincloud.com"
                           "/api/track/delhivery/2821234567890")
    assert "Authorization" not in calls[0][2]  # no key needed
    assert r["provider"] == "shiptrack" and r["status"] == "out_for_delivery"
    assert r["currentCity"] == "Chennai" and r["originCity"] == "Bengaluru"
    assert r["destinationCity"] == "Chennai" and r["eta"] == "2026-12-25"
    assert tracking.status()["providers"][0] == {
        "provider": "shiptrack", "configured": True, "label": "ShipTrack",
        "env": None, "freeAllowance": "Free, no key (Indian couriers)",
        "signupUrl": "https://shiptrack.aswincloud.com"}


def test_shiptrack_slug_map_and_unknown_courier_skips(monkeypatch):
    for name, slug in [("Blue Dart", "bluedart"), ("India Post", "indiapost"),
                       ("Flipkart", "ekart"), ("Professional Couriers", "tpc"),
                       ("Shree Maruti", "shreemaruti")]:
        assert tracking.SHIPTRACK_SLUGS[name.lower()] == slug
    # Unknown courier: ShipTrack must not spray carriers; falls to Trace.
    monkeypatch.setenv("TRACE_API_KEY", "trc_test")
    r = tracking.track("2821234567890", courier_name="Xpressbees", transports={
        "shiptrack": lambda *a: pytest.fail("must not call ShipTrack"),
        "trace": lambda *a: (200, TRACE_OK)})
    assert r["provider"] == "trace"
    assert r["attempts"][0]["provider"] == "shiptrack" and not r["attempts"][0]["ok"]


def test_shiptrack_base_url_override_and_error(monkeypatch):
    monkeypatch.setenv("SHIPTRACK_BASE_URL", "http://localhost:3000/")
    urls = []
    tracking.shiptrack_track("1234567890", "Blue Dart",
                             transport=lambda m, u, h, b: (urls.append(u), (200, SHIPTRACK_OK))[1])
    assert urls == ["http://localhost:3000/api/track/bluedart/1234567890"]
    with pytest.raises(tracking.TrackingError) as e:
        tracking.shiptrack_track("1234567890", "Blue Dart",
                                 transport=lambda *a: (404, {"error": "not_found",
                                                              "message": "no record"}))
    assert e.value.status == 404

def test_courier_cities_single_event_and_destination():
    # One courier scan still gives origin/current; out-for-delivery scan
    # city is the delivery city when provider has no destination field.
    r = tracking.normalize_shiptrack({
        "carrier": "delhivery", "trackingNumber": "123456",
        "status": "out_for_delivery",
        "events": [{"timestamp": "2026-12-25T09:00:00", "status": "out_for_delivery",
                    "location": "Chennai Hub", "description": "Out for delivery"}]},
        "delhivery")
    assert r["originCity"] == "Chennai" and r["currentCity"] == "Chennai"
    assert r["destinationCity"] == "Chennai"
    # Explicit provider origin/destination override scan-derived cities.
    r = tracking.normalize_shiptrack({
        "carrier": "delhivery", "trackingNumber": "123456", "status": "in_transit",
        "origin": "Mumbai", "destination": {"city": "Hyderabad"},
        "events": [{"timestamp": "2026-12-25T09:00:00", "status": "in_transit",
                    "location": "Bengaluru Hub", "description": "Arrived"}]},
        "delhivery")
    assert r["originCity"] == "Mumbai" and r["destinationCity"] == "Hyderabad"
    assert r["currentCity"] == "Bengaluru"

def test_route_points_chronological_deduped_journey():
    r = tracking.normalize_shiptrack({
        "carrier": "delhivery", "trackingNumber": "123456",
        "status": "out_for_delivery", "origin": "Mumbai",
        "destination": "Chennai",
        "events": [
            {"timestamp": "2026-12-25T09:00:00", "status": "out_for_delivery",
             "location": "Chennai Hub", "description": "Out for delivery"},
            {"timestamp": "2026-12-24T08:00:00", "status": "picked_up",
             "location": "Mumbai", "description": "Picked up"},
            {"timestamp": "2026-12-24T20:00:00", "status": "in_transit",
             "location": "Bengaluru Hub", "description": "Arrived at hub"},
            {"timestamp": "2026-12-24T23:00:00", "status": "in_transit",
             "location": "Bengaluru Sort Centre", "description": "Departed hub"},
            {"timestamp": "2026-12-25T07:00:00", "status": "in_transit",
             "location": "Chennai", "description": "Arrived in city"}]},
        "delhivery")
    pts = r["routePoints"]
    # Creation city first, every scan city in order, consecutive dupes gone.
    assert [p["city"] for p in pts] == ["Mumbai", "Bengaluru", "Chennai"]
    assert pts[0]["lat"] == 19.076 and pts[-1]["lng"] == 80.2707
    # Final point carries the latest scan, not the first Chennai scan.
    assert pts[-1]["status"] == "Out for delivery"
    assert pts[-1]["datetime"] == "2026-12-25T09:00:00"
    assert pts[1]["location"] == "Bengaluru Hub"
    assert r["originCity"] == "Mumbai" and r["currentCity"] == "Chennai"


def test_route_points_origin_prepended_and_ship24():
    # Provider origin differs from first scan: journey starts there.
    r = tracking.normalize_trace({
        "tracking_number": "1", "status": "in_transit", "origin": "Delhi",
        "events": [{"status": "in_transit", "description": "Arrived",
                    "location": "Jaipur Hub",
                    "timestamp": "2026-12-24T20:00:00Z"}]})
    assert [p["city"] for p in r["routePoints"]] == ["Delhi", "Jaipur"]
    assert r["routePoints"][0]["status"] == "Shipment created"
    # Ship24 path carries routePoints too; empty tracking -> [].
    from app import ship24 as s24
    assert s24._normalize_first({})["routePoints"] == []
    r = s24.normalize({
        "tracker": {"trackerId": "t1", "trackingNumber": "1"},
        "shipment": {"statusMilestone": "in_transit",
                     "sender": {"city": "Pune"},
                     "recipient": {"city": "Hyderabad"}},
        "events": [
            {"status": "Arrived", "statusMilestone": "in_transit",
             "occurrenceDatetime": "2026-12-24T20:00:00Z",
             "location": "Hyderabad", "courierCode": "delhivery"},
            {"status": "Picked up", "statusMilestone": "in_transit",
             "occurrenceDatetime": "2026-12-24T08:00:00Z",
             "location": "Pune", "courierCode": "delhivery"}]})
    assert [p["city"] for p in r["routePoints"]] == ["Pune", "Hyderabad"]
    assert r["destinationCity"] == "Hyderabad"


def test_mumbai_nerul_facility_single_event():
    # Screenshot bug: 'Mumbai_Nerul_C (Maharashtra)' parsed to no city,
    # so origin/current/destination all showed "updating from courier".
    from app.cities import find_cities_in_text
    assert [c["name"] for c in find_cities_in_text(
        "Mumbai_Nerul_C (Maharashtra)")] == ["Mumbai"]
    assert [c["name"] for c in find_cities_in_text("Nerul DC")] == ["Mumbai"]
    assert [c["name"] for c in find_cities_in_text(
        "Navi_Mumbai-HUB")] == ["Mumbai"]
    assert find_cities_in_text("Delhivery") == []  # not Delhi
    r = tracking.normalize_shiptrack({
        "carrier": "delhivery", "trackingNumber": "27722210630921",
        "status": "pending",
        "events": [{"timestamp": "2026-12-24T16:47:00", "status": "pending",
                    "location": "Mumbai_Nerul_C (Maharashtra)",
                    "description": "Shipment not ready for pickup"}]},
        "delhivery")
    assert r["status"] == "ordered"
    assert r["originCity"] == "Mumbai" and r["currentCity"] == "Mumbai"
    assert r["destinationCity"] is None  # courier has not shared it yet
    assert [p["city"] for p in r["routePoints"]] == ["Mumbai"]
    assert r["events"][0]["city"] == "Mumbai"
    assert r["events"][0]["lat"] == 19.076
