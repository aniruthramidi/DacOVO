import base64, datetime, os, sys, tempfile, time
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
                 internal_date=None, days_ago=0):
    if internal_date is None:
        internal_date = str(int((time.time() - days_ago * 86400) * 1000))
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
        assert "newer_than:45d" in params["q"]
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
    assert "gmailMissing" not in health  # env names never leak publicly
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


def _sync_with(monkeypatch, messages):
    def fake_get(access, path, params=None):
        if path == "/profile":
            return {"emailAddress": "user@example.com"}
        if path == "/messages":
            assert "newer_than:45d" in params["q"]
            return {"messages": [{"id": k} for k in messages]}
        return messages[path.rsplit("/", 1)[1]]
    monkeypatch.setattr(gmail, "exchange_code", lambda code: {
        "access_token": "access-123", "refresh_token": "refresh-123",
        "expires_in": 3600})
    monkeypatch.setattr(gmail, "gmail_get", fake_get)
    start = c.get("/api/gmail/auth/start").json()
    state = start["authUrl"].split("state=")[1]
    assert c.get("/api/gmail/auth/callback",
                 params={"code": "x", "state": state}).status_code == 200
    r = c.post("/api/gmail/sync",
               headers={"X-Trackly-Session": start["sessionId"]})
    assert r.status_code == 200
    return r.json()


def test_smart_import_skips_random_stuff(monkeypatch):
    messages = {
        # Real, recent, shipped -> keep, named from store (never generic).
        "keep": fake_message(
            "Your Blue Dart shipment has shipped", "noreply@bluedart.com",
            "AWB: 76512723266 has shipped from Mumbai", days_ago=1),
        # Recent delivered -> keep.
        "recent_delivered": fake_message(
            "Delivered: your Amazon order", "shipment-tracking@amazon.in",
            "Tracking ID: TBA111222333444 was delivered", days_ago=2),
        # Old delivered -> skip even though it has tracking.
        "old_delivered": fake_message(
            "Delivered: your Amazon order", "shipment-tracking@amazon.in",
            "Tracking ID: TBA555666777888 was delivered", days_ago=20),
        # Older than 45 days -> skip.
        "ancient": fake_message(
            "Delhivery: out for delivery", "noreply@delhivery.com",
            "AWB: 1112223334445 out for delivery", days_ago=60),
        # Confirmation alone (no shipping intent) -> not a parcel.
        "confirm": fake_message(
            "Order confirmed", "auto-confirm@amazon.in",
            "Thank you for your order. Order # 403-9999999-9999999. "
            "Tracking ID: TBA999888777666", days_ago=1),
        # Promo / refund / OTP / invoice -> skip.
        "promo": fake_message(
            "Sale: 50% off, shipped free!", "promo@shop.example",
            "Tracking ID: 1234567890123 shipped, use coupon SAVE50",
            days_ago=1),
        "refund": fake_message(
            "Refund initiated for your return", "noreply@amazon.in",
            "Tracking ID: TBA121212121212 return pickup scheduled",
            days_ago=1),
        "otp": fake_message(
            "Your OTP for delivery", "noreply@delhivery.com",
            "Your OTP is 123456. AWB: 2223334445556", days_ago=1),
        "invoice": fake_message(
            "Tax invoice for your order", "noreply@flipkart.com",
            "Invoice attached. Tracking ID: FMPC12345678 shipped",
            days_ago=1),
        # Tracking but unknown courier/store -> skip.
        "unknown": fake_message(
            "Your parcel has shipped", "hello@random.example",
            "Tracking ID: XYZ123456789 has shipped", days_ago=1),
    }
    data = _sync_with(monkeypatch, messages)
    ids = [p["tracking_id"] for p in data["parcels"]]
    assert ids == ["76512723266", "TBA111222333444"]  # active first
    assert data["parcels"][0]["item"] == "Blue Dart parcel"
    assert data["parcels"][1]["item"] == "Amazon order"
    assert all(p["item"] != "Parcel from email" for p in data["parcels"])
    assert all(p["confidence"] >= 60 for p in data["parcels"])
    reasons = data["skipped_reasons"]
    assert reasons["old_delivered"] == 1
    assert reasons["old"] == 1
    assert reasons["order_confirmation"] == 1
    assert reasons["promo"] == 1
    assert reasons["return_refund"] == 1
    assert reasons["otp"] == 1
    assert reasons["invoice"] == 1
    assert reasons["unknown_courier"] == 1
    assert data["skipped"] == sum(reasons.values()) == 8


def test_confirmation_enriches_but_does_not_duplicate(monkeypatch):
    messages = {
        "shipped": fake_message(
            "Your Amazon order has shipped", "shipment-tracking@amazon.in",
            "Tracking ID: TBA123456789012 dispatched", days_ago=1),
        "confirm": fake_message(
            "Order confirmed", "auto-confirm@amazon.in",
            "Thank you for your order of boAt Airdopes 141. "
            "Order # 403-1234567-1234567. Tracking ID: TBA123456789012",
            days_ago=3),
    }
    data = _sync_with(monkeypatch, messages)
    assert data["count"] == 1
    assert data["parcels"][0]["item"] == "boAt Airdopes 141"
    assert data["parcels"][0]["status"] == "shipped"


def test_old_delivery_not_resurrected_by_shipped_email(monkeypatch):
    messages = {
        "delivered": fake_message(
            "Delivered: your parcel", "noreply@delhivery.com",
            "AWB: 1234567890123 was delivered", days_ago=20),
        "shipped": fake_message(
            "Delhivery: shipped", "noreply@delhivery.com",
            "AWB: 1234567890123 has shipped", days_ago=30),
    }
    data = _sync_with(monkeypatch, messages)
    assert data["count"] == 0
    assert data["skipped_reasons"]["old_delivered"] == 1
