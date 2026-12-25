import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pytest
from fastapi.testclient import TestClient
from app import ship24, tracking
from app.main import app

c = TestClient(app)
RESULT = {"data": {"trackings": [{
    "tracker": {"trackerId": "tid-1", "trackingNumber": "2821234567890",
                "courierCode": ["delhivery"]},
    "shipment": {"statusMilestone": "out_for_delivery",
                 "statusCode": "delivery_out_for_delivery",
                 "originCountryCode": "IN", "destinationCountryCode": "IN",
                 "delivery": {"estimatedDeliveryDate": "2026-12-25T18:00:00"},
                 "recipient": {"city": "Chennai"}},
    "events": [
        {"status": "Out for delivery", "occurrenceDatetime": "2026-12-25T09:00:00",
         "location": "Chennai, Tamil Nadu", "courierCode": "delhivery",
         "statusMilestone": "out_for_delivery"},
        {"status": "Arrived at hub", "occurrenceDatetime": "2026-12-24T20:00:00",
         "location": "Bengaluru Hub", "courierCode": "delhivery",
         "statusMilestone": "in_transit"},
    ]}]}}


def fake_transport(calls):
    def t(method, url, headers, body):
        calls.append((method, url, headers, json.loads(body) if body else None))
        if method == "POST" and url.endswith("/trackers"):
            return 201, {"data": {"tracker": {"trackerId": "tid-1",
                          "trackingNumber": "2821234567890"}}}
        if url.endswith("/trackers/tid-1/results"):
            return 200, RESULT
        if "/trackers/search/" in url:
            return 200, RESULT
        if url.endswith("/couriers"):
            return 200, {"data": {"couriers": [
                {"courierCode": "delhivery", "courierName": "Delhivery",
                 "countryCode": "IN", "isPost": False, "website": None}]}}
        return 404, {"message": "nope", "errors": [{"code": "x", "message": "nope"}]}
    return t


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setenv("SHIP24_API_KEY", "test-key-not-real")


def test_track_creates_then_fetches_and_normalizes():
    calls = []
    r = ship24.track("2821234567890", courier_name="Delhivery",
                     transport=fake_transport(calls))
    assert calls[0][0] == "POST" and calls[0][1] == "https://api.ship24.com/public/v1/trackers"
    assert calls[0][2]["Authorization"] == "Bearer test-key-not-real"
    assert calls[0][3] == {"trackingNumber": "2821234567890",
                           "destinationCountryCode": "IN",
                           "courierCode": ["delhivery"], "courierName": "Delhivery"}
    assert calls[1][1].endswith("/trackers/tid-1/results")
    assert r["status"] == "out_for_delivery" and r["eta"].startswith("2026-12-25")
    assert r["currentCity"] == "Chennai" and r["originCity"] == "Bengaluru"
    assert r["destinationCity"] == "Chennai" and r["courier"] == "delhivery"
    assert r["events"][0]["lat"] is not None  # mapped to cities dataset


def test_milestone_mapping():
    for ms, want in [("pending", "ordered"), ("info_received", "ordered"),
                     ("in_transit", "shipped"), ("delivered", "delivered"),
                     ("exception", "exception"), ("failed_attempt", "exception"),
                     ("available_for_pickup", "out_for_delivery")]:
        n = ship24.normalize({"shipment": {"statusMilestone": ms}, "events": []})
        assert n["status"] == want, ms


def test_couriers_and_search():
    calls = []
    assert ship24.list_couriers(transport=fake_transport(calls))[0]["courierCode"] == "delhivery"
    assert ship24.get_results_by_number("2821234567890",
                                        transport=fake_transport([]))["status"] == "out_for_delivery"


def test_not_configured_503(monkeypatch):
    monkeypatch.delenv("SHIP24_API_KEY", raising=False)
    assert ship24.status()["configured"] is False
    # Legacy provider routes are gone (quota/cache bypass + key-name leak).
    r = c.post("/api/ship24/track", json={"trackingNumber": "2821234567890"})
    assert r.status_code == 404 and "SHIP24_API_KEY" not in r.text
    assert c.get("/api/ship24/status").status_code == 404


def test_api_error_passthrough(monkeypatch):
    def bad(method, url, headers, body):
        return 401, {"message": "bad key",
                     "errors": [{"code": "auth_invalid_api_key", "message": "bad key"}]}
    with pytest.raises(ship24.Ship24Error) as e:
        ship24.create_tracker("2821234567890", transport=bad)
    assert e.value.status == 401 and "bad key" not in e.value.message


def test_routes_with_mocked_transport(monkeypatch):
    monkeypatch.setattr(ship24, "_transport", fake_transport([]))
    # Unified route only; provider internals stripped from the response.
    tracking.TRANSPORTS["shiptrack"] = lambda *a: (404, {})
    r = c.post("/api/tracking/track", json={"trackingNumber": "2821234567890",
                                          "courier": "Delhivery"})
    assert r.status_code == 200 and r.json()["status"] == "out_for_delivery"
    assert "provider" not in r.json() and "attempts" not in r.json()
    assert c.get("/api/ship24/couriers").status_code == 404
    h = c.get("/api/health").json(); assert isinstance(h["ship24Configured"], bool)
    assert "SHIP24_API_KEY" not in str(h)
