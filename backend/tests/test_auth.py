import uuid

from fastapi.testclient import TestClient

from app.main import app
from app import auth

client = TestClient(app)


def _email():
    return f"user-{uuid.uuid4().hex[:10]}@example.com"


def test_signup_signin_me_signout():
    email = _email()
    r = client.post("/api/auth/signup", json={
        "name": "Test", "email": email, "password": "secret123"})
    assert r.status_code == 200, r.text
    token = r.json()["token"]
    assert r.json()["user"]["email"] == email
    # duplicate signup rejected
    r2 = client.post("/api/auth/signup", json={
        "name": "Test", "email": email, "password": "secret123"})
    assert r2.status_code == 409
    # wrong password rejected, generic message
    bad = client.post("/api/auth/signin", json={
        "email": email, "password": "wrong123"})
    assert bad.status_code == 401
    # signin + me
    ok = client.post("/api/auth/signin", json={
        "email": email, "password": "secret123"})
    assert ok.status_code == 200
    token = ok.json()["token"]
    me = client.get("/api/auth/me", headers={"X-Dacovo-Auth": token})
    assert me.status_code == 200
    assert me.json()["user"]["email"] == email
    # signout revokes
    client.post("/api/auth/signout", headers={"X-Dacovo-Auth": token})
    gone = client.get("/api/auth/me", headers={"X-Dacovo-Auth": token})
    assert gone.status_code == 401


def test_weak_password_and_bad_email_rejected():
    r = client.post("/api/auth/signup", json={
        "name": "T", "email": _email(), "password": "short"})
    assert r.status_code == 422
    r = client.post("/api/auth/signup", json={
        "name": "T", "email": "not-an-email", "password": "secret123"})
    assert r.status_code == 422


def test_password_hashing():
    stored = auth.hash_password("secret123")
    assert "secret123" not in stored
    assert auth.verify_password("secret123", stored)
    assert not auth.verify_password("secret124", stored)
