from __future__ import annotations
"""Dacovo accounts: email + password signup/signin.

Passwords are PBKDF2-HMAC-SHA256 (600k iterations, per-user salt) —
never stored or logged in plain text. Session tokens are random;
only their SHA-256 hash is stored. Python 3.9 compatible.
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


def _new_session(conn, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    now = time.time()
    conn.execute(
        "INSERT INTO auth_sessions(token_hash,user_id,created_at,expires_at)"
        " VALUES(?,?,?,?)",
        (_db.hash_id(token), user_id, now, now + SESSION_TTL))
    return token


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


def delete_account(token: Optional[str]) -> bool:
    user = user_for_token(token)
    if not user:
        return False
    with _db.connection() as conn:
        _ensure_tables(conn)
        conn.execute("DELETE FROM auth_sessions WHERE user_id=?", (user["id"],))
        conn.execute("DELETE FROM users WHERE id=?", (user["id"],))
    return True
