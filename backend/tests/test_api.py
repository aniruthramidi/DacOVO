import os, sys, tempfile
os.environ["PARCELTRACK_DB"] = tempfile.mktemp(suffix=".db")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from app.main import app
c = TestClient(app)

def test_health():
    r = c.get("/api/health"); assert r.status_code == 200 and r.json()["ok"]

def test_parse_email_endpoint():
    r = c.post("/api/parse-email", json={"subject": "Shipped",
        "body": "Tracking ID: TBA123456789012", "sender": "shipment-tracking@amazon.in"})
    assert r.status_code == 200 and r.json()["courier"] == "Amazon"

def test_parcel_crud():
    r = c.post("/api/parcels", json={"tracking_id": "ABC123456", "courier": "DTDC", "item": "Shoes"})
    assert r.status_code == 200; pid = r.json()["id"]
    assert c.post("/api/parcels", json={"tracking_id": "ABC123456"}).status_code == 409
    assert any(p["id"] == pid for p in c.get("/api/parcels").json())
    r = c.patch(f"/api/parcels/{pid}", json={"tracking_id": "ABC123456", "status": "delivered"})
    assert r.json()["status"] == "delivered"
    assert c.delete(f"/api/parcels/{pid}").status_code == 200

def test_gmail_not_configured():
    assert c.get("/api/gmail/auth/start").status_code in (200, 503)

def test_cities_endpoint():
    r = c.get("/api/cities", params={"q": "beng"})
    assert r.status_code == 200
    names = [c["name"] for c in r.json()["cities"]]
    assert "Bengaluru" in names
    assert r.json()["total"] >= 25
    assert c.get("/api/cities").json()["cities"]

def test_integration_docs_hidden_and_copyright():
    assert c.get("/docs").status_code == 404
    assert c.get("/redoc").status_code == 404
    assert c.get("/openapi.json").status_code == 404
    root = c.get("/")
    assert root.json() == {"ok": True, "service": "Trackly",
        "copyright": "© 2026 Aniruth Reddy. All rights reserved."}
    assert root.headers["x-robots-tag"] == "noindex, nofollow"
    assert "Disallow: /" in c.get("/robots.txt").text
    assert c.get("/api/health").json()["copyright"].startswith("© 2026 Aniruth Reddy")
