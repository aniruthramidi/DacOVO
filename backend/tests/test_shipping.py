from fastapi.testclient import TestClient
from app.main import app
from app.shipping import estimate

client = TestClient(app)

def test_estimate_city_to_city():
    r = estimate("Mumbai", "Bengaluru", 1.0)
    assert r["zone"] in ("National", "Long distance")
    assert len(r["results"]) == 7
    assert sum(x["cheapest"] for x in r["results"]) == 1
    assert sum(x["fastest"] for x in r["results"]) == 1
    assert all(x["priceHigh"] > x["priceLow"] for x in r["results"])

def test_volumetric_and_cod():
    plain = estimate("110001", "400001", 0.5)
    bulky = estimate("110001", "400001", 0.5, 40, 40, 40, "standard", True)
    assert bulky["volumetricWeightKg"] == 12.8
    assert bulky["chargeableWeightKg"] == 13.0
    assert bulky["results"][0]["priceLow"] > plain["results"][0]["priceLow"]

def test_endpoint_validation():
    ok = client.post("/api/shipping/estimate", json={
        "origin": "Chennai", "destination": "560001", "weight_kg": 2})
    assert ok.status_code == 200 and ok.json()["results"]
    bad = client.post("/api/shipping/estimate", json={
        "origin": "Nowhereville", "destination": "560001", "weight_kg": 2})
    assert bad.status_code == 422
    heavy = client.post("/api/shipping/estimate", json={
        "origin": "Chennai", "destination": "Delhi", "weight_kg": 500})
    assert heavy.status_code == 422


def test_shiprocket_live_and_fallback(monkeypatch):
    from app import shiprocket
    monkeypatch.setenv("SHIPROCKET_EMAIL", "api@example.com")
    monkeypatch.setenv("SHIPROCKET_PASSWORD", "test-only")
    shiprocket._token.update(value="", expires=0.0)
    calls = []
    def fake(method, url, headers, body):
        calls.append((method, url, headers))
        if url.endswith("/auth/login"):
            return 200, {"token": "tok-test"}
        return 200, {"data": {"available_courier_companies": [
            {"courier_name": "Delhivery", "rate": 120, "cod": 1,
             "estimated_delivery_days": "3-4", "rating": 4.2},
            {"courier_name": "Blue Dart", "rate": 210, "cod": 0,
             "estimated_delivery_days": "2"},
            {"courier_name": "Blocked Co", "rate": 10, "blocked": 1,
             "estimated_delivery_days": "1"}]}}
    monkeypatch.setattr(shiprocket, "TRANSPORT", fake)
    r = estimate("500001", "560001", 1.0, cod=True)
    assert r["source"] == "live" and "Live Shiprocket" in r["note"]
    assert [x["courier"] for x in r["results"]] == ["Delhivery", "Blue Dart"]
    assert r["results"][0]["priceLow"] == r["results"][0]["priceHigh"] == 120
    assert r["results"][0]["cheapest"] and r["results"][1]["fastest"]
    assert "pickup_postcode=500001" in calls[1][1] and "cod=1" in calls[1][1]
    # auth failure -> honest estimate fallback, never labelled live
    shiprocket._token.update(value="", expires=0.0)
    monkeypatch.setattr(shiprocket, "TRANSPORT",
                        lambda *a: (401, {"message": "bad"}))
    r2 = estimate("500001", "560001", 1.0)
    assert r2["source"] == "estimate" and "Estimate only" in r2["note"]
    # city route never calls live (needs pincodes)
    r3 = estimate("Hyderabad", "Bengaluru", 1.0)
    assert r3["source"] == "estimate"
    h = client.get("/api/health").json()
    assert h["shiprocketConfigured"] is True
    assert "test-only" not in str(h) and "api@example.com" not in str(h)
