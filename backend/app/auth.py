from __future__ import annotations
"""Dacovo accounts: email + password, email reset links.

Passwords are PBKDF2-HMAC-SHA256 (600k iterations, per-user salt) —
never stored or logged in plain text. Session tokens, password-reset
tokens and legacy one-time recovery codes are random; only SHA-256
hashes are stored. Password reset is via an expiring single-use
email link (see mailer.py); recovery-code endpoints remain as hidden
backend compatibility for accounts created before email reset.
Python 3.9 compatible.
"""
import hashlib
import hmac
import os
import re
import secrets
import time
import uuid
from typing import Optional

from . import db as _db

SESSION_TTL = 30 * 24 * 3600
_EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$")


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def valid_email(email: str) -> bool:
    return bool(_EMAIL_RE.match(normalize_email(email)))


def hash_password(password: str, salt: Optional[bytes] = None) -> str:
    salt = salt or os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)
    return "pbkdf2$600000$%s$%s" % (salt.hex(), dk.hex())


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iters, salt_hex, dk_hex = stored.split("$")
        dk = hashlib.pbkdf2_hmac("sha256", password.encode(),
                                 bytes.fromhex(salt_hex), int(iters))
        return hmac.compare_digest(dk.hex(), dk_hex)
    except Exception:
        return False


def _ensure_tables(conn) -> None:
    real = "DOUBLE PRECISION" if _db.is_postgres() else "REAL"
    conn.execute(
        "CREATE TABLE IF NOT EXISTS users("
        "id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT,"
        " password_hash TEXT, created_at %s)" % real)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS auth_sessions("
        "token_hash TEXT PRIMARY KEY, user_id TEXT, created_at %s,"
        " expires_at %s)" % (real, real))
    conn.execute(
        "CREATE TABLE IF NOT EXISTS recovery_codes("
        "code_hash TEXT PRIMARY KEY, user_id TEXT, created_at %s,"
        " used_at %s)" % (real, real))
    conn.execute(
        "CREATE TABLE IF NOT EXISTS password_reset_tokens("
        "token_hash TEXT PRIMARY KEY, user_id TEXT, created_at %s,"
        " expires_at %s, used_at %s)" % (real, real, real))


def _new_session(conn, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    now = time.time()
    conn.execute(
        "INSERT INTO auth_sessions(token_hash,user_id,created_at,expires_at)"
        " VALUES(?,?,?,?)",
        (_db.hash_id(token), user_id, now, now + SESSION_TTL))
    return token


_RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O/1/I/L


def _normalize_recovery(code: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (code or "").upper())


def _recovery_hash(code: str) -> str:
    return hashlib.sha256(_normalize_recovery(code).encode()).hexdigest()


def _new_recovery_codes(conn, user_id: str, count: int = 5) -> list:
    """Replace all unused codes; return plaintext codes (shown once)."""
    conn.execute(
        "DELETE FROM recovery_codes WHERE user_id=? AND used_at IS NULL",
        (user_id,))
    codes = []
    for _ in range(count):
        raw = "".join(secrets.choice(_RECOVERY_ALPHABET) for _ in range(12))
        code = "DACO-%s-%s-%s" % (raw[:4], raw[4:8], raw[8:])
        conn.execute(
            "INSERT INTO recovery_codes(code_hash,user_id,created_at,used_at)"
            " VALUES(?,?,?,NULL)",
            (_recovery_hash(code), user_id, time.time()))
        codes.append(code)
    return codes


def signup(name: str, email: str, password: str) -> dict:
    email = normalize_email(email)
    with _db.connection() as conn:
        _ensure_tables(conn)
        existing = conn.fetchone_dict(
            "SELECT id FROM users WHERE email=?", (email,))
        if existing:
            raise ValueError("exists")
        user_id = uuid.uuid4().hex
        conn.execute(
            "INSERT INTO users(id,email,name,password_hash,created_at)"
            " VALUES(?,?,?,?,?)",
            (user_id, email, (name or "").strip()[:80] or email.split("@")[0],
             hash_password(password), time.time()))
        token = _new_session(conn, user_id)
        row = conn.fetchone_dict(
            "SELECT id,email,name FROM users WHERE id=?", (user_id,))
    return {"token": token, "user": row}


def signin(email: str, password: str) -> Optional[dict]:
    email = normalize_email(email)
    with _db.connection() as conn:
        _ensure_tables(conn)
        row = conn.fetchone_dict(
            "SELECT id,email,name,password_hash FROM users WHERE email=?",
            (email,))
        # Constant-ish work even for unknown emails (no user oracle).
        stored = row["password_hash"] if row else hash_password("dummy", b"\x00" * 16)
        if not row or not verify_password(password, stored):
            return None
        token = _new_session(conn, row["id"])
    return {"token": token,
            "user": {"id": row["id"], "email": row["email"], "name": row["name"]}}


def user_for_token(token: Optional[str]) -> Optional[dict]:
    if not token:
        return None
    with _db.connection() as conn:
        _ensure_tables(conn)
        row = conn.fetchone_dict(
            "SELECT u.id,u.email,u.name FROM auth_sessions s"
            " JOIN users u ON u.id=s.user_id"
            " WHERE s.token_hash=? AND s.expires_at>?",
            (_db.hash_id(token), time.time()))
    return row


def signout(token: Optional[str]) -> None:
    if not token:
        return
    with _db.connection() as conn:
        _ensure_tables(conn)
        conn.execute("DELETE FROM auth_sessions WHERE token_hash=?",
                     (_db.hash_id(token),))


def delete_account(token: Optional[str], password: str,
                   confirmation: str) -> bool:
    """Delete only after re-verifying the one-way password hash and
    the exact typed confirmation. Any mismatch is a generic False;
    access is never generated from a failed check."""
    if not token:
        # Same PBKDF2 work as a real check; no timing oracle.
        verify_password(password or "", hash_password("dummy", b"\x00" * 16))
        return False
    with _db.connection() as conn:
        _ensure_tables(conn)
        row = conn.fetchone_dict(
            "SELECT u.id,u.password_hash FROM auth_sessions s"
            " JOIN users u ON u.id=s.user_id"
            " WHERE s.token_hash=? AND s.expires_at>?",
            (_db.hash_id(token), time.time()))
        stored = row["password_hash"] if row else hash_password(
            "dummy", b"\x00" * 16)
        password_ok = verify_password(password or "", stored)
        if not row or not password_ok or confirmation != "DELETE":
            return False
        # v1.4.0 account data goes with the account.
        for table, col in (
                ("cloud_records", "user_id"),
                ("push_registrations", "user_id"),
                ("seller_api_keys", "user_id"),
                ("referral_claims", "referred_user_id"),
                ("referral_claims", "referrer_user_id"),
                ("referrals", "user_id"),
                ("team_members", "user_id")):
            try:
                conn.execute(
                    f"DELETE FROM {table} WHERE {col}=?", (row["id"],))
            except Exception:
                pass
        try:
            conn.execute(
                "DELETE FROM team_members WHERE team_id IN "
                "(SELECT id FROM teams WHERE owner_user_id=?)", (row["id"],))
            conn.execute(
                "DELETE FROM teams WHERE owner_user_id=?", (row["id"],))
        except Exception:
            pass
        conn.execute("DELETE FROM auth_sessions WHERE user_id=?", (row["id"],))
        conn.execute("DELETE FROM recovery_codes WHERE user_id=?", (row["id"],))
        conn.execute(
            "DELETE FROM password_reset_tokens WHERE user_id=?", (row["id"],))
        conn.execute("DELETE FROM users WHERE id=?", (row["id"],))
    return True


def regenerate_recovery_codes(token: Optional[str]) -> Optional[list]:
    user = user_for_token(token)
    if not user:
        return None
    with _db.connection() as conn:
        _ensure_tables(conn)
        return _new_recovery_codes(conn, user["id"])


def reset_password(email: str, recovery_code: str,
                   new_password: str) -> Optional[dict]:
    """Reset with a one-time recovery code. Generic None on any failure
    (unknown email, wrong/used code) — no account oracle. On success:
    code consumed, all old sessions revoked, fresh session + fresh
    recovery codes issued."""
    email = normalize_email(email)
    code_hash = _recovery_hash(recovery_code)
    with _db.connection() as conn:
        _ensure_tables(conn)
        row = conn.fetchone_dict(
            "SELECT id,email,name FROM users WHERE email=?", (email,))
        match = None
        if row:
            match = conn.fetchone_dict(
                "SELECT code_hash FROM recovery_codes WHERE code_hash=?"
                " AND user_id=? AND used_at IS NULL",
                (code_hash, row["id"]))
        if not row or not match:
            # Dummy hashing work keeps timing uninformative.
            hash_password("dummy", b"\x00" * 16)
            return None
        now = time.time()
        conn.execute(
            "UPDATE recovery_codes SET used_at=? WHERE code_hash=?",
            (now, code_hash))
        conn.execute(
            "UPDATE users SET password_hash=? WHERE id=?",
            (hash_password(new_password), row["id"]))
        # v1.4.0 account data goes with the account.
        for table, col in (
                ("cloud_records", "user_id"),
                ("push_registrations", "user_id"),
                ("seller_api_keys", "user_id"),
                ("referral_claims", "referred_user_id"),
                ("referral_claims", "referrer_user_id"),
                ("referrals", "user_id"),
                ("team_members", "user_id")):
            try:
                conn.execute(
                    f"DELETE FROM {table} WHERE {col}=?", (row["id"],))
            except Exception:
                pass
        try:
            conn.execute(
                "DELETE FROM team_members WHERE team_id IN "
                "(SELECT id FROM teams WHERE owner_user_id=?)", (row["id"],))
            conn.execute(
                "DELETE FROM teams WHERE owner_user_id=?", (row["id"],))
        except Exception:
            pass
        conn.execute("DELETE FROM auth_sessions WHERE user_id=?", (row["id"],))
        token = _new_session(conn, row["id"])
        codes = _new_recovery_codes(conn, row["id"])
    return {"token": token, "user": row, "recoveryCodes": codes}


# ---------- email password reset (hashed, expiring, single-use) ----------
def _reset_token_hash(token: str) -> str:
    return hashlib.sha256((token or "").strip().encode()).hexdigest()


def request_password_reset(email: str, ttl_seconds: int) -> Optional[str]:
    """Create a reset token for an existing account; return the raw
    token (only its SHA-256 hash is stored) or None. Callers must
    respond generically either way — no account oracle. Any earlier
    unused tokens for the user are invalidated."""
    email = normalize_email(email)
    with _db.connection() as conn:
        _ensure_tables(conn)
        row = conn.fetchone_dict(
            "SELECT id FROM users WHERE email=?", (email,))
        if not row:
            return None
        now = time.time()
        conn.execute(
            "UPDATE password_reset_tokens SET used_at=?"
            " WHERE user_id=? AND used_at IS NULL", (now, row["id"]))
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO password_reset_tokens"
            "(token_hash,user_id,created_at,expires_at,used_at)"
            " VALUES(?,?,?,?,NULL)",
            (_reset_token_hash(token), row["id"], now, now + ttl_seconds))
    return token


def reset_password_with_token(token: str,
                              new_password: str) -> Optional[dict]:
    """Consume a reset token. Generic None for unknown/expired/used
    tokens. On success: token consumed, sibling tokens + legacy
    recovery codes invalidated, ALL sessions revoked, fresh session
    issued so the user lands signed in."""
    token_hash = _reset_token_hash(token)
    with _db.connection() as conn:
        _ensure_tables(conn)
        row = conn.fetchone_dict(
            "SELECT u.id,u.email,u.name FROM password_reset_tokens t"
            " JOIN users u ON u.id=t.user_id"
            " WHERE t.token_hash=? AND t.used_at IS NULL"
            " AND t.expires_at>?",
            (token_hash, time.time()))
        if not row:
            hash_password("dummy", b"\x00" * 16)  # uninformative timing
            return None
        now = time.time()
        conn.execute(
            "UPDATE password_reset_tokens SET used_at=?"
            " WHERE user_id=? AND used_at IS NULL", (now, row["id"]))
        conn.execute(
            "UPDATE recovery_codes SET used_at=?"
            " WHERE user_id=? AND used_at IS NULL", (now, row["id"]))
        conn.execute(
            "UPDATE users SET password_hash=? WHERE id=?",
            (hash_password(new_password), row["id"]))
        # v1.4.0 account data goes with the account.
        for table, col in (
                ("cloud_records", "user_id"),
                ("push_registrations", "user_id"),
                ("seller_api_keys", "user_id"),
                ("referral_claims", "referred_user_id"),
                ("referral_claims", "referrer_user_id"),
                ("referrals", "user_id"),
                ("team_members", "user_id")):
            try:
                conn.execute(
                    f"DELETE FROM {table} WHERE {col}=?", (row["id"],))
            except Exception:
                pass
        try:
            conn.execute(
                "DELETE FROM team_members WHERE team_id IN "
                "(SELECT id FROM teams WHERE owner_user_id=?)", (row["id"],))
            conn.execute(
                "DELETE FROM teams WHERE owner_user_id=?", (row["id"],))
        except Exception:
            pass
        conn.execute("DELETE FROM auth_sessions WHERE user_id=?", (row["id"],))
        session = _new_session(conn, row["id"])
    return {"token": session, "user": row}
