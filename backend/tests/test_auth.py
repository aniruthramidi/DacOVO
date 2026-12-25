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


def test_recovery_code_reset_flow():
    email = _email()
    r = client.post("/api/auth/signup", json={
        "name": "Rec", "email": email, "password": "secret123"})
    assert r.status_code == 200, r.text
    codes = r.json()["recoveryCodes"]
    assert len(codes) == 5 and all(c.startswith("DACO-") for c in codes)
    old_token = r.json()["token"]
    # Wrong code and unknown email: same generic 401.
    for payload in (
            {"email": email, "recovery_code": "DACO-AAAA-AAAA-AAAA",
             "new_password": "newsecret456"},
            {"email": _email(), "recovery_code": codes[0],
             "new_password": "newsecret456"}):
        bad = client.post("/api/auth/reset-password", json=payload)
        assert bad.status_code == 401
        assert "recovery code is incorrect" in bad.json()["detail"]
    # Weak new password rejected before consuming the code.
    weak = client.post("/api/auth/reset-password", json={
        "email": email, "recovery_code": codes[0],
        "new_password": "short"})
    assert weak.status_code == 422
    # Correct code (formatting-insensitive) resets + revokes old session.
    ok = client.post("/api/auth/reset-password", json={
        "email": email,
        "recovery_code": codes[0].lower().replace("-", " "),
        "new_password": "newsecret456"})
    assert ok.status_code == 200, ok.text
    assert len(ok.json()["recoveryCodes"]) == 5
    assert client.get("/api/auth/me",
                      headers={"X-Dacovo-Auth": old_token}).status_code == 401
    # Old password dead, new password works, used code cannot replay.
    assert client.post("/api/auth/signin", json={
        "email": email, "password": "secret123"}).status_code == 401
    assert client.post("/api/auth/signin", json={
        "email": email, "password": "newsecret456"}).status_code == 200
    replay = client.post("/api/auth/reset-password", json={
        "email": email, "recovery_code": codes[0],
        "new_password": "another789"})
    assert replay.status_code == 401
    # Sibling codes from signup were invalidated by the reset reissue.
    sibling = client.post("/api/auth/reset-password", json={
        "email": email, "recovery_code": codes[1],
        "new_password": "another789"})
    assert sibling.status_code == 401


def test_regenerate_recovery_codes_requires_auth():
    assert client.post("/api/auth/recovery-codes").status_code == 401
    email = _email()
    r = client.post("/api/auth/signup", json={
        "name": "Regen", "email": email, "password": "secret123"})
    token = r.json()["token"]
    old_codes = r.json()["recoveryCodes"]
    regen = client.post("/api/auth/recovery-codes",
                        headers={"X-Dacovo-Auth": token})
    assert regen.status_code == 200
    assert len(regen.json()["recoveryCodes"]) == 5
    assert regen.json()["recoveryCodes"] != old_codes
    # Old code no longer resets.
    stale = client.post("/api/auth/reset-password", json={
        "email": email, "recovery_code": old_codes[0],
        "new_password": "newsecret456"})
    assert stale.status_code == 401


def test_password_stored_only_as_salted_one_way_hash():
    from app import db
    email = _email()
    plain = "Plaintext9-never-stored"
    r = client.post("/api/auth/signup", json={
        "name": "Hash", "email": email, "password": plain})
    assert r.status_code == 200, r.text
    assert plain not in r.text
    with db.connection() as conn:
        row = conn.fetchone_dict(
            "SELECT password_hash FROM users WHERE email=?", (email,))
    stored = row["password_hash"]
    assert plain not in stored
    parts = stored.split("$")
    assert parts[0] == "pbkdf2" and int(parts[1]) == 600000
    assert len(parts[2]) == 32 and len(parts[3]) == 64  # salt + dk hex
    # Same password, different user -> different salt/hash.
    email2 = _email()
    assert client.post("/api/auth/signup", json={
        "name": "Hash2", "email": email2,
        "password": plain}).status_code == 200
    with db.connection() as conn:
        row2 = conn.fetchone_dict(
            "SELECT password_hash FROM users WHERE email=?", (email2,))
    assert row2["password_hash"] != stored
    # Login: hash of input compared; wrong password denied generically,
    # no token/access generated.
    bad = client.post("/api/auth/signin", json={
        "email": email, "password": "Wrongpass9"})
    assert bad.status_code == 401
    assert "token" not in bad.json()
    assert bad.json()["detail"] == "Username or password is incorrect"
    unknown = client.post("/api/auth/signin", json={
        "email": _email(), "password": plain})
    assert unknown.status_code == 401
    assert unknown.json()["detail"] == bad.json()["detail"]


def test_delete_account_requires_password_and_delete_and_removes_all():
    from app import db
    email = _email()
    r = client.post("/api/auth/signup", json={
        "name": "Del", "email": email, "password": "secret123"})
    assert r.status_code == 200, r.text
    token, codes = r.json()["token"], r.json()["recoveryCodes"]
    # Second live session too: deletion must revoke every session.
    token2 = client.post("/api/auth/signin", json={
        "email": email, "password": "secret123"}).json()["token"]
    h = {"X-Dacovo-Auth": token}
    # No password/confirmation, wrong password, wrong typed word,
    # and no session: all denied, account untouched.
    assert client.post("/api/auth/delete", headers=h,
                       json={}).status_code == 422
    for payload, headers in (
            ({"password": "wrong123", "confirmation": "DELETE"}, h),
            ({"password": "secret123", "confirmation": "delete"}, h),
            ({"password": "secret123", "confirmation": "DELETE"}, {})):
        denied = client.post("/api/auth/delete", headers=headers,
                             json=payload)
        assert denied.status_code == 401, denied.text
        assert denied.json()["detail"] == \
            "Password or confirmation is incorrect."
    assert client.get("/api/auth/me", headers=h).status_code == 200
    # Correct password + DELETE removes user, sessions, recovery codes.
    ok = client.post("/api/auth/delete", headers=h, json={
        "password": "secret123", "confirmation": "DELETE"})
    assert ok.status_code == 200, ok.text
    for t in (token, token2):
        assert client.get("/api/auth/me", headers={
            "X-Dacovo-Auth": t}).status_code == 401
    assert client.post("/api/auth/signin", json={
        "email": email, "password": "secret123"}).status_code == 401
    assert client.post("/api/auth/reset-password", json={
        "email": email, "recovery_code": codes[0],
        "new_password": "newsecret456"}).status_code == 401
    with db.connection() as conn:
        assert conn.fetchone_dict(
            "SELECT id FROM users WHERE email=?", (email,)) is None
        assert conn.fetchone_dict(
            "SELECT COUNT(*) AS n FROM recovery_codes rc"
            " LEFT JOIN users u ON u.id=rc.user_id"
            " WHERE u.id IS NULL")["n"] == 0
    # Email is free to sign up again after deletion.
    assert client.post("/api/auth/signup", json={
        "name": "Del", "email": email,
        "password": "secret123"}).status_code == 200
