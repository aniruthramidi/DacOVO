import os, sys, tempfile
os.environ["PARCELTRACK_DB"] = tempfile.mktemp(suffix=".db")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from app.main import app
from app import db
import time as _time
c = TestClient(app)
H = {"X-Trackly-Session": "test-session", "X-Trackly-Client": "app"}


def _session():
    db.save_session("test-session", {"connected": True, "access_token": "a",
        "refresh_token": "r", "token_expires": _time.time() + 3600,
        "email": "user@example.com", "created": _time.time(),
        "expires": _time.time() + 3600})

def test_health():
    r = c.get("/api/health"); assert r.status_code == 200 and r.json()["ok"]

def test_parse_email_endpoint():
    _session()
    r = c.post("/api/parse-email", headers=H, json={"subject": "Shipped",
        "body": "Tracking ID: TBA123456789012", "sender": "shipment-tracking@amazon.in"})
    assert r.status_code == 200 and r.json()["courier"] == "Amazon"

def test_parcel_crud():
    _session()
    assert c.get("/api/parcels").status_code == 401  # never a public list
    r = c.post("/api/parcels", headers=H, json={"tracking_id": "ABC123456", "courier": "DTDC", "item": "Shoes"})
    assert r.status_code == 200; pid = r.json()["id"]
    # Idempotent create: same owner + tracking ID returns existing parcel.
    again = c.post("/api/parcels", headers=H, json={"tracking_id": "ABC123456"})
    assert again.status_code == 200 and again.json()["id"] == pid
    assert any(p["id"] == pid for p in c.get("/api/parcels", headers=H).json())
    r = c.patch(f"/api/parcels/{pid}", headers=H, json={"tracking_id": "ABC123456", "status": "delivered"})
    assert r.json()["status"] == "delivered"
    assert c.delete(f"/api/parcels/{pid}", headers=H).status_code == 200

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
    assert root.json() == {"ok": True, "service": "Dacovo",
        "copyright": "© 2026 Aniruth Reddy. All rights reserved."}
    assert root.headers["x-robots-tag"] == "noindex, nofollow"
    assert "Disallow: /" in c.get("/robots.txt").text
    health = c.get("/api/health").json()
    assert set(health) == {"ok", "service", "gmailConfigured", "persistent",
            "shiprocketConfigured", "traceConfigured", "ship24Configured",
            "lastscannedConfigured", "emailResetConfigured",
            "gmailCronConfigured", "webPushConfigured",
            "pushSendingConfigured"}
