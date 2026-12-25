import os, sys, tempfile, time
os.environ.setdefault("PARCELTRACK_DB", tempfile.mktemp(suffix=".db"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from app.main import app
from app import db, gmail, security, tracking

c = TestClient(app)


def _session(sid="sec-session"):
    db.save_session(sid, {"connected": True, "access_token": "a",
        "refresh_token": "r", "token_expires": time.time() + 3600,
        "email": "user@example.com", "created": time.time(),
        "expires": time.time() + 3600})
    return {"X-Trackly-Session": sid, "X-Trackly-Client": "app"}


def test_security_headers_and_locked_cors():
    r = c.get("/api/health", headers={"Origin": "https://evil.example"})
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert r.headers["referrer-policy"] == "no-referrer"
    assert "access-control-allow-origin" not in r.headers
    assert set(r.json()) == {"ok", "service", "gmailConfigured", "persistent",
            "shiprocketConfigured", "traceConfigured", "ship24Configured",
            "lastscannedConfigured", "emailResetConfigured",
            "gmailCronConfigured", "webPushConfigured",
            "pushSendingConfigured"}


def test_cors_allows_pwa_gmail_headers():
    # Web/PWA Gmail calls send session + device-secret headers; the
    # browser preflight must allow both (origin itself stays locked
    # to CORS_ORIGINS, asserted above).
    from fastapi.middleware.cors import CORSMiddleware
    opts = next(m.kwargs for m in app.user_middleware
                if m.cls is CORSMiddleware)
    assert "X-Trackly-Session" in opts["allow_headers"]
    assert "X-Trackly-Device-Secret" in opts["allow_headers"]
    assert opts["allow_credentials"] is False


def test_scanner_paths_and_methods_blocked():
    for path in ("/.env", "/wp-admin", "/.git/config", "/api/../.env",
                 "/phpmyadmin", "/x.php"):
        assert c.get(path).status_code == 404, path
    assert c.request("TRACE", "/api/health").status_code == 405


def test_rate_limit_429_retry_after(monkeypatch):
    monkeypatch.setenv("TRACKLY_RATE_LIMITS", "on")
    monkeypatch.setenv("RATE_LIMIT_GMAIL_AUTH", "2")
    # Unique-ish bucket via a fresh client IP is not available in
    # TestClient, so clear prior events first.
    with db.connection() as conn:
        conn.execute("DELETE FROM rate_limit_events")
    codes = [c.get("/api/gmail/auth/start").status_code for _ in range(3)]
    assert codes[-1] == 429
    r = c.get("/api/gmail/auth/start")
    assert r.status_code == 429 and int(r.headers["retry-after"]) >= 1
    assert "wait" in r.json()["detail"]


def test_rate_limit_db_sliding_window():
    bucket = f"test:{time.time()}"
    assert db.rate_limit_hit(bucket, 2, 60)[0]
    assert db.rate_limit_hit(bucket, 2, 60)[0]
    allowed, retry = db.rate_limit_hit(bucket, 2, 60)
    assert not allowed and retry >= 1
    # Only hashes stored.
    with db.connection() as conn:
        rows = conn.fetchall_dicts("SELECT bucket_hash FROM rate_limit_events")
    assert all(bucket not in row["bucket_hash"] for row in rows)


def test_body_size_and_validation():
    big = {"trackingNumber": "ABC123456", "courier": "DTDC",
           "pad": "x" * 40000}
    assert c.post("/api/tracking/track", json=big).status_code == 413
    r = c.post("/api/tracking/track",
               json={"trackingNumber": "!!bad!!", "courier": "DTDC"})
    assert r.status_code == 422 and "!!bad!!" not in r.text
    r = c.post("/api/tracking/track",
               json={"trackingNumber": "ABC123456", "courier": "EvilCorp"})
    assert r.status_code == 422


def test_tracking_cache_and_provider_stripped(monkeypatch):
    calls = []
    def fake(tid, courier_name=None):
        calls.append(tid)
        return {"provider": "secret-provider", "attempts": [{"x": 1}],
                "trackerId": None, "trackingNumber": tid,
                "status": "shipped", "milestone": "in_transit",
                "eta": None, "courier": courier_name,
                "currentCity": "Mumbai", "originCity": "Mumbai",
                "destinationCity": None, "routePoints": [],
                "events": [{"status": "Shipped", "datetime": None,
                            "location": "Mumbai", "city": "Mumbai",
                            "courierCode": "hidden", "milestone": "x"}]}
    monkeypatch.setattr(tracking, "track", fake)
    body = {"trackingNumber": "CACHE123456", "courier": "Delhivery"}
    r1 = c.post("/api/tracking/track", json=body)
    r2 = c.post("/api/tracking/track", json=body)
    assert r1.status_code == r2.status_code == 200
    assert len(calls) == 1  # second served from 12-min cache
    assert "provider" not in r1.json() and "attempts" not in r1.json()
    assert "courierCode" not in r1.json()["events"][0]
    assert "secret-provider" not in r1.text


def test_parcels_scoped_and_privacy_export_delete(monkeypatch):
    h = _session("owner-a")
    other = _session("owner-b")
    r = c.post("/api/parcels", headers=h, json={
        "tracking_id": "PRIV123456", "courier": "DTDC", "item": "Shoes"})
    assert r.status_code == 200 and "owner_hash" not in r.json()
    assert c.get("/api/parcels", headers=other).json() == []
    assert c.get("/api/privacy/export").status_code == 401
    export = c.get("/api/privacy/export", headers=h)
    assert export.status_code == 200
    assert export.json()["account"]["email"] == "user@example.com"
    assert len(export.json()["backendParcels"]) == 1
    assert "access_token" not in export.text
    revoked = []
    monkeypatch.setattr(gmail, "_post_form",
                        lambda url, fields: revoked.append(url) or {})
    deleted = c.post("/api/privacy/delete", headers=h)
    assert deleted.status_code == 200
    assert deleted.json()["parcelsDeleted"] == 1
    assert deleted.json()["sessionDeleted"] is True
    assert revoked  # Google revoke attempted
    assert c.get("/api/privacy/export", headers=h).status_code == 401


def test_gmail_requires_encryption_with_postgres(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "secret")
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@host/db")
    monkeypatch.delenv("TOKEN_ENCRYPTION_KEY", raising=False)
    assert gmail.configured() is False
    from cryptography.fernet import Fernet
    monkeypatch.setenv("TOKEN_ENCRYPTION_KEY",
                       Fernet.generate_key().decode())
    assert gmail.configured() is True


def test_audit_log_no_pii():
    c.get("/api/tracking/track/SECRET123456?courier=Delhivery")
    with db.connection() as conn:
        rows = conn.fetchall_dicts(
            "SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 5")
    assert rows
    assert all("SECRET123456" not in str(row) for row in rows)
    assert all("testclient" not in str(row) for row in rows)


def test_security_helpers():
    assert security.normalize_tracking_id(" abc-123456 ") == "ABC-123456"
    assert security.normalize_courier("bluedart") == "Blue Dart"
    assert security.path_template("/api/parcels/abc12345678") == \
        "/api/parcels/{id}"
