"""User-isolation / IDOR audit: user B must never reach user A's
parcels, session, export, sync, or batch refresh — by guessing parcel
ids, tracking ids, or session ids. Tampered/expired/revoked sessions
all get the same generic 401."""
import os, sys, tempfile, time
os.environ.setdefault("PARCELTRACK_DB", tempfile.mktemp(suffix=".db"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from app.main import app
from app import db, gmail, tracking

c = TestClient(app)
SECRET_A = "device-secret-a-0123456789abcdef"


def _session(sid, email):
    db.save_session(sid, {"connected": True, "access_token": "a",
        "refresh_token": "r", "token_expires": time.time() + 3600,
        "email": email, "created": time.time(),
        "expires": time.time() + 3600})
    return {"X-Trackly-Session": sid, "X-Trackly-Client": "app"}


def _make_parcel(headers, tid="ISOA12345678"):
    r = c.post("/api/parcels", headers=headers, json={
        "tracking_id": tid, "courier": "Delhivery", "item": "A's shoes",
        "store": "Amazon", "order_id": "403-1111111-1111111"})
    assert r.status_code == 200, r.text
    return r.json()


def test_b_cannot_read_update_delete_a_parcel():
    a = _session("iso-user-a", "a@example.com")
    b = _session("iso-user-b", "b@example.com")
    parcel = _make_parcel(a)
    pid = parcel["id"]
    assert len(pid) >= 32  # unguessable id
    assert "owner_hash" not in parcel
    # B's list never contains A's parcel (by id or tracking id).
    b_list = c.get("/api/parcels", headers=b).json()
    assert all(p["id"] != pid for p in b_list)
    assert all(p["tracking_id"] != "ISOA12345678" for p in b_list)
    # B cannot update or delete A's parcel by id: generic 404.
    r = c.patch(f"/api/parcels/{pid}", headers=b, json={
        "tracking_id": "ISOA12345678", "courier": "Delhivery",
        "status": "delivered", "item": "hijacked"})
    assert r.status_code == 404 and "hijacked" not in r.text
    assert c.delete(f"/api/parcels/{pid}", headers=b).status_code == 404
    # A's parcel untouched.
    a_list = c.get("/api/parcels", headers=a).json()
    mine = [p for p in a_list if p["id"] == pid]
    assert mine and mine[0]["item"] == "A's shoes"
    assert mine[0]["status"] != "delivered"
    # B adding the same tracking id gets B's own separate parcel.
    b_parcel = _make_parcel(b)
    assert b_parcel["id"] != pid
    assert c.delete(f"/api/parcels/{b_parcel['id']}",
                    headers=b).status_code == 200
    assert any(p["id"] == pid
               for p in c.get("/api/parcels", headers=a).json())


def test_b_cannot_export_delete_or_sync_as_a(monkeypatch):
    a = _session("iso2-user-a", "a2@example.com")
    b = _session("iso2-user-b", "b2@example.com")
    _make_parcel(a, "ISOA87654321")
    export_b = c.get("/api/privacy/export", headers=b).json()
    assert export_b["account"]["email"] == "b2@example.com"
    assert all(p["tracking_id"] != "ISOA87654321"
               for p in export_b["backendParcels"])
    # B deleting own data must not touch A.
    monkeypatch.setattr(gmail, "_post_form", lambda url, fields: {})
    assert c.post("/api/privacy/delete", headers=b).status_code == 200
    assert any(p["tracking_id"] == "ISOA87654321"
               for p in c.get("/api/parcels", headers=a).json())
    # Sync/parse/batch are bound to the caller's own session only.
    synced_for = []
    monkeypatch.setattr(gmail, "sync",
                        lambda sid: synced_for.append(sid) or
                        {"scanned": 0, "count": 0, "parcels": []})
    b2 = _session("iso2-user-b", "b2@example.com")
    assert c.post("/api/gmail/sync", headers=b2).status_code == 200
    assert synced_for == ["iso2-user-b"]


def test_tampered_expired_revoked_sessions_generic_401():
    a = _session("iso3-user-a", "a3@example.com")
    _make_parcel(a, "ISOA55555555")
    bad_ids = ["iso3-user-aX", "iso3-user-", "", "x" * 64,
               "../../etc/passwd", "iso3-user-a\x00"]
    details = set()
    for bad in bad_ids:
        h = {"X-Trackly-Session": bad, "X-Trackly-Client": "app"}
        for method, path in (("GET", "/api/parcels"),
                             ("GET", "/api/privacy/export"),
                             ("POST", "/api/gmail/sync"),
                             ("POST", "/api/tracking/refresh-batch")):
            r = c.request(method, path, headers=h,
                          json={"items": []} if method == "POST" else None)
            assert r.status_code == 401, (bad, path, r.status_code)
            details.add(r.json()["detail"])
    assert len(details) == 1  # identical generic message, no oracle
    # Expired session.
    db.save_session("iso3-expired", {"connected": True,
        "access_token": "a", "refresh_token": "r",
        "token_expires": time.time() + 3600, "email": "e@example.com",
        "created": time.time() - 100, "expires": time.time() - 1})
    h = {"X-Trackly-Session": "iso3-expired", "X-Trackly-Client": "app"}
    assert c.get("/api/parcels", headers=h).status_code == 401
    # Revoked (logged out) session.
    db.delete_session("iso3-user-a")
    assert c.get("/api/parcels", headers=a).status_code == 401
    assert c.get("/api/gmail/status", headers=a).json()["connected"] \
        is False


def test_session_rotation_on_login_and_claim(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-client-id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-client-secret")
    monkeypatch.setattr(gmail, "exchange_code", lambda code: {
        "access_token": "at", "refresh_token": "rt", "expires_in": 3600})
    monkeypatch.setattr(gmail, "gmail_get",
                        lambda token, path, params=None:
                        {"emailAddress": "rot@example.com"})
    h = {"X-Trackly-Client": "app",
         "X-Trackly-Device-Secret": SECRET_A}
    start = c.get("/api/gmail/auth/start", headers=h).json()
    old_sid = start["sessionId"]
    state = start["authUrl"].split("state=")[1].split("&")[0]
    # A parcel created under the pending session must migrate.
    pending = {"X-Trackly-Session": old_sid, "X-Trackly-Client": "app"}
    parcel = _make_parcel(pending, "ROTA12345678")
    # Complete Google sign-in (browser callback).
    r = c.get(f"/api/gmail/auth/callback?code=abc&state={state}")
    assert r.status_code == 200
    # Old id is dead for API use (tombstone, generic 401).
    assert c.get("/api/parcels", headers=pending).status_code == 401
    assert c.post("/api/gmail/sync", headers=pending).status_code == 401
    # Wrong device secret cannot claim the rotated id.
    wrong = {**pending, "X-Trackly-Device-Secret": "wrong-secret-value"}
    status = c.get("/api/gmail/status", headers=wrong).json()
    assert status["connected"] is False and "sessionId" not in status
    # Right secret claims exactly once; new id differs and works.
    status = c.get("/api/gmail/status", headers={**pending, **h}).json()
    assert status["connected"] is True
    new_sid = status["sessionId"]
    assert new_sid and new_sid != old_sid
    again = c.get("/api/gmail/status", headers={**pending, **h}).json()
    assert "sessionId" not in again and again["connected"] is False
    fresh = {"X-Trackly-Session": new_sid, "X-Trackly-Client": "app"}
    parcels = c.get("/api/parcels", headers=fresh).json()
    assert any(p["id"] == parcel["id"] for p in parcels)  # migrated
    # State replay still rejected.
    r2 = c.get(f"/api/gmail/auth/callback?code=abc&state={state}")
    assert r2.status_code == 400
