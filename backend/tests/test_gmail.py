import base64, os, sys, tempfile
os.environ["PARCELTRACK_DB"] = tempfile.mktemp(suffix=".db")
os.environ["TRACKLY_GMAIL_SESSIONS"] = tempfile.mktemp(suffix=".json")
os.environ["GOOGLE_CLIENT_ID"] = "test-client-id"
os.environ["GOOGLE_CLIENT_SECRET"] = "test-secret"
os.environ.pop("GOOGLE_REDIRECT_URI", None)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from app import gmail
from app.main import app

c = TestClient(app)


def b64(text):
    return base64.urlsafe_b64encode(text.encode()).decode()


def fake_message(subject, sender, body, snippet="", html_body="",
                 internal_date="1766557800000"):
    parts = [{"mimeType": "text/plain", "body": {"data": b64(body)}}]
    if html_body:
        parts.append({"mimeType": "text/html",
                      "body": {"data": b64(html_body)}})
    return {"snippet": snippet, "internalDate": internal_date, "payload": {
        "mimeType": "multipart/alternative",
        "headers": [{"name": "Subject", "value": subject},
                    {"name": "From", "value": sender},
                    {"name": "Date", "value": "Thu, 24 Dec 2026 10:00:00 +0530"}],
        "parts": parts}}


MESSAGES = {
    "m1": fake_message(
        "Your Amazon order has shipped", "shipment-tracking@amazon.in",
        "Tracking ID: TBA123456789012 dispatched from Bengaluru to Chennai",
        snippet="Arriving tomorrow"),
    "m2": fake_message(  # duplicate tracking id, older order confirmation
        "Amazon: order placed", "auto-confirm@amazon.in",
        "Your order of boAt Airdopes 141 has been placed. "
        "Order # 403-1234567-1234567. Sold by: RetailNet. Quantity: 1. "
        "Order total: \u20b91,299. Tracking ID: TBA123456789012",
        html_body='<img src="https://m.media-amazon.example/images/I/airdopes.jpg" alt="boAt Airdopes 141" width="120">'),
    "m3": fake_message(
        "Delhivery: out for delivery", "noreply@delhivery.com",
        "AWB: 1234567890123 out for delivery in Chennai"),
    "m4": fake_message("Sale ends soon", "promo@shop.example",
                       "50% off everything today"),
}


def fake_gmail_get(access, path, params=None):
    assert access == "access-123"
    if path == "/profile":
        return {"emailAddress": "user@example.com"}
    if path == "/messages":
        assert "newer_than:90d" in params["q"]
        return {"messages": [{"id": k} for k in MESSAGES]}
    if path.startswith("/messages/"):
        return MESSAGES[path.rsplit("/", 1)[1]]
    raise AssertionError(path)


def connect(monkeypatch):
    monkeypatch.setattr(gmail, "exchange_code", lambda code: {
        "access_token": "access-123", "refresh_token": "refresh-123",
        "expires_in": 3600})
    monkeypatch.setattr(gmail, "gmail_get", fake_gmail_get)
    start = c.get("/api/gmail/auth/start")
    assert start.status_code == 200
    data = start.json()
    assert "accounts.google.com" in data["authUrl"]
    assert "gmail.readonly" in data["authUrl"]
    assert "trackly-beta-three.vercel.app" in data["authUrl"]
    state = data["authUrl"].split("state=")[1]
    cb = c.get("/api/gmail/auth/callback",
               params={"code": "auth-code", "state": state})
    assert cb.status_code == 200
    assert "Gmail connected" in cb.text and "Sync now" in cb.text
    assert "Stub" not in cb.text
    cookie = cb.headers.get("set-cookie", "")
    assert gmail.COOKIE_NAME in cookie and "HttpOnly" in cookie
    assert "Secure" in cookie
    return data["sessionId"]


def test_health_requires_id_and_secret(monkeypatch):
    assert c.get("/api/health").json()["gmailConfigured"] is True
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET")
    health = c.get("/api/health").json()
    assert health["gmailConfigured"] is False
    assert health["gmailMissing"] == ["GOOGLE_CLIENT_SECRET"]
    r = c.get("/api/gmail/auth/start")
    assert r.status_code == 503
    assert "unavailable" in r.json()["detail"]  # no integration details leaked
    assert "Vercel" not in r.json()["detail"]
    cb = c.get("/api/gmail/auth/callback", params={"code": "x"})
    assert "GOOGLE_CLIENT_SECRET" not in cb.text and "Vercel" not in cb.text
    assert "noindex" in cb.text and "Aniruth Reddy" in cb.text


def test_callback_no_code_is_html_not_stub():
    r = c.get("/api/gmail/auth/callback")
    assert r.status_code == 400
    assert "text/html" in r.headers["content-type"]
    assert "Connect Gmail" in r.text and "Stub" not in r.text
    assert "#00E5FF" in r.text  # cyan on black


def test_full_flow_status_sync_logout(monkeypatch):
    sid = connect(monkeypatch)
    headers = {"X-Trackly-Session": sid}
    status = c.get("/api/gmail/status", headers=headers).json()
    assert status["connected"] is True
    assert status["email"] == "user@example.com"
    # cookie alone also works (browser over HTTPS; pass it manually here)
    cookie = {"Cookie": f"{gmail.COOKIE_NAME}={sid}"}
    assert c.get("/api/gmail/status", headers=cookie).json()["connected"] is True

    r = c.post("/api/gmail/sync", headers=headers)
    assert r.status_code == 200
    data = r.json()
    assert data["scanned"] == 4
    assert data["count"] == 2  # deduped, promo email ignored
    ids = [p["tracking_id"] for p in data["parcels"]]
    assert ids == ["TBA123456789012", "1234567890123"]
    amazon = data["parcels"][0]
    assert amazon["courier"] == "Amazon" and amazon["source"] == "email"
    # Order details merged from the older confirmation email.
    assert amazon["store"] == "Amazon"
    assert amazon["item"] == "boAt Airdopes 141"
    assert amazon["order_id"] == "403-1234567-1234567"
    assert amazon["seller"] == "RetailNet" and amazon["quantity"] == 1
    assert amazon["amount"] == "\u20b91,299"
    assert amazon["product_image_url"].endswith("airdopes.jpg")
    assert amazon["email_subject"] == "Your Amazon order has shipped"
    assert amazon["email_date"]
    assert amazon["origin_city"] == "Bengaluru"
    assert amazon["destination_city"] == "Chennai"
    assert data["parcels"][1]["status"] == "out_for_delivery"

    monkeypatch.setattr(gmail, "_post_form", lambda url, fields: {})
    out = c.post("/api/gmail/logout", headers=headers)
    assert out.json()["connected"] is False
    assert c.get("/api/gmail/status", headers=headers).json()["connected"] is False
    assert c.post("/api/gmail/sync", headers=headers).status_code == 401


def test_sync_requires_connection():
    r = c.post("/api/gmail/sync", headers={"X-Trackly-Session": "nope"})
    assert r.status_code == 401


def test_state_replay_rejected(monkeypatch):
    monkeypatch.setattr(gmail, "exchange_code", lambda code: {
        "access_token": "access-123", "expires_in": 3600})
    monkeypatch.setattr(gmail, "gmail_get", fake_gmail_get)
    start = c.get("/api/gmail/auth/start").json()
    state = start["authUrl"].split("state=")[1]
    assert c.get("/api/gmail/auth/callback",
                 params={"code": "x", "state": state}).status_code == 200
    replay = c.get("/api/gmail/auth/callback",
                   params={"code": "x", "state": state})
    assert replay.status_code == 400 and "expired" in replay.text
