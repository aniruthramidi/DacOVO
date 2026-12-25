import os
import uuid

from fastapi.testclient import TestClient

from app.main import app
from app import db, gmail, v14

client = TestClient(app)


def _user():
    email = f"v14-{uuid.uuid4().hex[:10]}@example.com"
    r = client.post("/api/auth/signup", json={
        "name": "V14", "email": email, "password": "secret123"})
    assert r.status_code == 200, r.text
    return email, r.json()["token"]


def _headers(token):
    return {"X-Dacovo-Auth": token}


def test_cloud_sync_is_account_scoped_and_last_write_wins():
    _, token_a = _user()
    _, token_b = _user()
    payload = {"records": [{
        "key": "ABC12345", "updatedAt": 200,
        "payload": {"trackingId": "ABC12345", "item": "Book"}}]}
    r = client.post("/api/cloud/sync/parcel", json=payload,
                    headers=_headers(token_a))
    assert r.status_code == 200, r.text
    assert r.json()["accepted"] == 1
    stale = client.post("/api/cloud/sync/parcel", json={"records": [{
        "key": "ABC12345", "updatedAt": 100,
        "payload": {"trackingId": "ABC12345", "item": "Old"}}]},
        headers=_headers(token_a))
    assert stale.json()["records"][0]["payload"]["item"] == "Book"
    other = client.get("/api/cloud/records/parcel",
                       headers=_headers(token_b))
    assert other.json()["count"] == 0
    assert client.post("/api/cloud/sync/parcel", json=payload).status_code == 401


def test_push_registration_stores_encrypted_payload_shape():
    _, token = _user()
    r = client.post("/api/push/register", json={
        "device_id": "device-test-123", "platform": "expo",
        "subscription": {"expoPushToken": "ExponentPushToken[abc123]"}},
        headers=_headers(token))
    assert r.status_code == 200, r.text
    assert r.json()["registered"] is True
    assert "ExponentPushToken" not in r.text
    status = client.get("/api/push/config", headers={
        **_headers(token), "X-Trackly-Device-Id": "device-test-123"})
    assert status.json()["registrations"] >= 1
    removed = client.post("/api/push/unregister", json={
        "device_id": "device-test-123", "platform": "expo"})
    assert removed.json()["removed"] == 1


def test_seller_api_key_is_hashed_and_can_create_shipment():
    _, token = _user()
    created = client.post("/api/seller/api-keys", json={"name": "Shop"},
                          headers=_headers(token))
    assert created.status_code == 200, created.text
    raw = created.json()["apiKey"]
    listed = client.get("/api/seller/api-keys", headers=_headers(token))
    assert raw not in listed.text
    with db.connection() as conn:
        row = conn.fetchone_dict(
            "SELECT key_hash FROM seller_api_keys WHERE id=?",
            (created.json()["id"],))
    assert raw not in row["key_hash"]
    shipment = client.post("/api/seller/shipments", json={
        "trackingId": "SELL12345", "courier": "Delhivery",
        "item": "Shoes", "amount": "999", "codAmount": "999"},
        headers={"X-Dacovo-Api-Key": raw})
    assert shipment.status_code == 200, shipment.text
    dash = client.get("/api/seller/dashboard", headers=_headers(token))
    assert dash.json()["shipments"] == 1
    assert dash.json()["codDue"] == 999
    revoked = client.delete(
        f"/api/seller/api-keys/{created.json()['id']}",
        headers=_headers(token))
    assert revoked.status_code == 200
    assert client.get("/api/seller/shipments",
                      headers={"X-Dacovo-Api-Key": raw}).status_code == 401


def test_referral_and_team_roles():
    email_a, token_a = _user()
    email_b, token_b = _user()
    referral = client.get("/api/referral", headers=_headers(token_a))
    code = referral.json()["code"]
    assert code.startswith("DACO-")
    claim = client.post("/api/referral/claim", json={"code": code},
                        headers=_headers(token_b))
    assert claim.json()["claimed"] is True

    team = client.post("/api/teams", json={"name": "Ops"},
                       headers=_headers(token_a)).json()["team"]
    invite = client.post(f"/api/teams/{team['id']}/invite", json={
        "email": email_b, "role": "viewer"}, headers=_headers(token_a))
    assert invite.status_code == 200, invite.text
    # Invited viewer cannot read until accepting with matching email.
    assert client.get(f"/api/teams/{team['id']}/parcels",
                      headers=_headers(token_b)).status_code == 403
    assert client.post(f"/api/teams/{team['id']}/accept",
                       headers=_headers(token_b)).status_code == 200
    assert client.get(f"/api/teams/{team['id']}/parcels",
                      headers=_headers(token_b)).status_code == 200
    # Viewer is read-only.
    denied = client.post(f"/api/teams/{team['id']}/parcels", json={
        "parcel": {"trackingId": "TEAM12345"}},
        headers=_headers(token_b))
    assert denied.status_code == 403
    added = client.post(f"/api/teams/{team['id']}/parcels", json={
        "parcel": {"trackingId": "TEAM12345", "item": "Box"}},
        headers=_headers(token_a))
    assert added.status_code == 200, added.text
    listed = client.get(f"/api/teams/{team['id']}/parcels",
                        headers=_headers(token_b))
    assert listed.json()["parcels"][0]["trackingId"] == "TEAM12345"


def test_gmail_auto_queue_never_auto_adds_and_dismissed_stays_gone(
        monkeypatch):
    sid = "sid-" + uuid.uuid4().hex
    session_hash = db.hash_id(sid)
    parcel = {"tracking_id": "GMAIL12345", "courier": "Delhivery",
              "item": "Book", "status": "shipped", "confidence": 90}
    assert v14.queue_gmail_candidates(session_hash, [parcel]) == 1
    assert v14.gmail_review_queue(session_hash)[0]["tracking_id"] == \
        "GMAIL12345"
    assert v14.decide_gmail_candidate(
        session_hash, "GMAIL12345", "dismissed")
    assert v14.queue_gmail_candidates(session_hash, [parcel]) == 0
    assert v14.gmail_review_queue(session_hash) == []

    monkeypatch.setenv("CRON_SECRET", "test-cron-secret")
    bad = client.post("/api/cron/gmail-auto-import",
                      headers={"X-Cron-Secret": "wrong"})
    assert bad.status_code == 401
    ok = client.post("/api/cron/gmail-auto-import",
                     headers={"X-Cron-Secret": "test-cron-secret"})
    assert ok.status_code == 200, ok.text
    assert ok.json()["autoAdded"] == 0
    monkeypatch.delenv("CRON_SECRET", raising=False)
    assert client.post("/api/cron/gmail-auto-import").status_code == 503


def test_gmail_sync_by_hash_uses_connected_session(monkeypatch):
    sid = "sid-" + uuid.uuid4().hex
    db.save_session(sid, {
        "connected": True, "access_token": "access",
        "refresh_token": "refresh", "token_expires": 9999999999,
        "email": "a@example.com", "created": 1, "expires": 9999999999})
    monkeypatch.setattr(gmail, "configured", lambda: True)
    monkeypatch.setattr(
        gmail, "gmail_get",
        lambda access, path, params=None: {"messages": []})
    result = gmail.sync_by_hash(db.hash_id(sid))
    assert result["ok"] is True
    assert result["parcels"] == []
