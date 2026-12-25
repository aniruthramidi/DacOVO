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
