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
    assert "recoveryCodes" not in r.json()  # codes UI removed
    old_token = r.json()["token"]
    # Hidden backend compat: codes still mintable via the old endpoint.
    codes = client.post("/api/auth/recovery-codes",
                        headers={"X-Dacovo-Auth": old_token}
                        ).json()["recoveryCodes"]
    assert len(codes) == 5 and all(c.startswith("DACO-") for c in codes)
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
    old_codes = client.post("/api/auth/recovery-codes",
                            headers={"X-Dacovo-Auth": token}
                            ).json()["recoveryCodes"]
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
    token = r.json()["token"]
    codes = client.post("/api/auth/recovery-codes",
                        headers={"X-Dacovo-Auth": token}
                        ).json()["recoveryCodes"]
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


def test_email_password_reset_flow(monkeypatch):
    from app import db, mailer
    from app import main as main_mod
    sent = []
    monkeypatch.setattr(mailer, "configured", lambda: True)
    monkeypatch.setattr(
        mailer, "send_password_reset",
        lambda email, link: sent.append((email, link)) or True)
    email = _email()
    r = client.post("/api/auth/signup", json={
        "name": "Mail", "email": email, "password": "secret123"})
    assert r.status_code == 200, r.text
    old_token = r.json()["token"]
    # Generic response: known and unknown emails look identical;
    # mail only actually goes to the real account.
    known = client.post("/api/auth/forgot-password", json={"email": email})
    unknown = client.post("/api/auth/forgot-password",
                          json={"email": _email()})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert known.json()["emailResetConfigured"] is True
    assert len(sent) == 1 and sent[0][0] == email
    link = sent[0][1]
    assert "/reset-password?token=" in link
    token = link.split("token=")[1]
    # Only the hash is stored — raw token nowhere in the DB row.
    with db.connection() as conn:
        rows = conn.fetchall_dicts(
            "SELECT token_hash FROM password_reset_tokens")
    assert rows and all(token not in row["token_hash"] for row in rows)
    # Weak password rejected without consuming the token.
    assert client.post("/api/auth/reset-password-token", json={
        "token": token, "new_password": "short"}).status_code == 422
    # Wrong token: generic 401.
    bad = client.post("/api/auth/reset-password-token", json={
        "token": "x" * 43, "new_password": "newsecret456"})
    assert bad.status_code == 401
    assert "invalid or has expired" in bad.json()["detail"]
    # Correct token resets, revokes old session, signs in fresh.
    ok = client.post("/api/auth/reset-password-token", json={
        "token": token, "new_password": "newsecret456"})
    assert ok.status_code == 200, ok.text
    assert client.get("/api/auth/me", headers={
        "X-Dacovo-Auth": old_token}).status_code == 401
    assert client.get("/api/auth/me", headers={
        "X-Dacovo-Auth": ok.json()["token"]}).status_code == 200
    assert client.post("/api/auth/signin", json={
        "email": email, "password": "secret123"}).status_code == 401
    assert client.post("/api/auth/signin", json={
        "email": email, "password": "newsecret456"}).status_code == 200
    # Single-use: replaying the link fails.
    assert client.post("/api/auth/reset-password-token", json={
        "token": token, "new_password": "another789"}).status_code == 401
    # A second request invalidates the first unused link; expiry too.
    client.post("/api/auth/forgot-password", json={"email": email})
    first = sent[-1][1].split("token=")[1]
    client.post("/api/auth/forgot-password", json={"email": email})
    second = sent[-1][1].split("token=")[1]
    assert first != second
    assert client.post("/api/auth/reset-password-token", json={
        "token": first, "new_password": "another789"}).status_code == 401
    with db.connection() as conn:
        conn.execute(
            "UPDATE password_reset_tokens SET expires_at=0"
            " WHERE used_at IS NULL")
    assert client.post("/api/auth/reset-password-token", json={
        "token": second, "new_password": "another789"}).status_code == 401
    assert main_mod is not None


def test_email_reset_unconfigured_is_honest(monkeypatch):
    from app import mailer
    for var in ("RESEND_API_KEY", "SMTP_HOST", "MAIL_FROM", "SMTP_FROM"):
        monkeypatch.delenv(var, raising=False)
    assert mailer.configured() is False
    health = client.get("/api/health").json()
    assert health["emailResetConfigured"] is False
    # Still generic, but flags setup as missing for every caller.
    r = client.post("/api/auth/forgot-password",
                    json={"email": _email()})
    assert r.status_code == 200
    assert r.json()["emailResetConfigured"] is False
    assert "reset link is on its way" in r.json()["message"]
    # Env config flips the boolean (Resend or SMTP).
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.setenv("MAIL_FROM", "Dacovo <no-reply@example.com>")
    assert mailer.provider() == "resend" and mailer.configured()
    monkeypatch.delenv("RESEND_API_KEY")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    assert mailer.provider() == "smtp" and mailer.configured()
