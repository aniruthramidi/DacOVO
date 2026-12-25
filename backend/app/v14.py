from __future__ import annotations
from typing import Optional
"""v1.4.0 account/platform features.

Honest external limits are deliberate: this module registers push
endpoints/tokens and queues Gmail candidates for review; it does not
pretend to send APNs/FCM/Web Push or book courier services without the
provider credentials/accounts those actions require.
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid

from . import db as _db

ROLES = ("owner", "admin", "member", "viewer")
ROLE_RANK = {role: len(ROLES) - i for i, role in enumerate(ROLES)}
RECORD_KINDS = {
    "parcel", "expense", "warranty", "refund", "subscription",
    "seller_shipment", "team_parcel", "preference",
}


def _now() -> float:
    return time.time()


def _json_loads(value, fallback):
    try:
        return json.loads(value) if value else fallback
    except Exception:
        return fallback


def _clean_payload(payload: dict, limit: int = 24000) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("payload")
    text = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    if len(text.encode("utf-8")) > limit:
        raise ValueError("payload too large")
    # Round-trip so only JSON-safe values are stored.
    return json.loads(text)


# --- Gmail periodic import: opt-in + review queue, never silent add -------
def gmail_auto_status(session_hash: str) -> dict:
    with _db.connection() as conn:
        row = conn.fetchone_dict(
            "SELECT * FROM gmail_auto_settings WHERE session_hash=?",
            (session_hash,))
        pending = conn.fetchone_dict(
            "SELECT COUNT(*) AS n FROM gmail_review_queue "
            "WHERE session_hash=? AND status='pending'", (session_hash,))
    return {
        "enabled": bool(row and row.get("enabled")),
        "lastRunAt": row.get("last_run_at") if row else None,
        "nextRunAt": row.get("next_run_at") if row else None,
        "pendingReview": int((pending or {}).get("n") or 0),
        "intervalHours": 24,
        "cronConfigured": bool(os.environ.get("CRON_SECRET")),
        "reviewBeforeAdd": True,
    }


def set_gmail_auto(session_hash: str, enabled: bool) -> dict:
    now = _now()
    next_run = now + 24 * 3600 if enabled else None
    with _db.connection() as conn:
        conn.execute(
            "INSERT INTO gmail_auto_settings(session_hash,enabled,"
            "last_run_at,next_run_at,updated_at) VALUES (?,?,?,?,?) "
            "ON CONFLICT(session_hash) DO UPDATE SET "
            "enabled=excluded.enabled,next_run_at=excluded.next_run_at,"
            "updated_at=excluded.updated_at",
            (session_hash, 1 if enabled else 0, None, next_run, now))
    return gmail_auto_status(session_hash)


def queue_gmail_candidates(session_hash: str, parcels: list) -> int:
    now = _now()
    queued = 0
    with _db.connection() as conn:
        for parcel in parcels[:100]:
            tracking = re.sub(r"[^A-Z0-9-]", "",
                              str(parcel.get("tracking_id") or "").upper())
            if not tracking:
                continue
            payload = _clean_payload(parcel, 12000)
            existing = conn.fetchone_dict(
                "SELECT status FROM gmail_review_queue "
                "WHERE session_hash=? AND tracking_norm=?",
                (session_hash, tracking))
            # A dismissed/approved candidate is not resurrected by cron.
            if existing and existing.get("status") != "pending":
                continue
            conn.execute(
                "INSERT INTO gmail_review_queue(id,session_hash,"
                "tracking_norm,payload,status,created_at,updated_at) "
                "VALUES (?,?,?,?,?,?,?) "
                "ON CONFLICT(session_hash,tracking_norm) DO UPDATE SET "
                "payload=excluded.payload,updated_at=excluded.updated_at",
                (uuid.uuid4().hex, session_hash, tracking,
                 json.dumps(payload, separators=(",", ":")), "pending",
                 now, now))
            queued += 1
    return queued


def gmail_review_queue(session_hash: str) -> list:
    with _db.connection() as conn:
        rows = conn.fetchall_dicts(
            "SELECT payload,created_at,updated_at FROM gmail_review_queue "
            "WHERE session_hash=? AND status='pending' "
            "ORDER BY updated_at DESC LIMIT 100", (session_hash,))
    out = []
    for row in rows:
        parcel = _json_loads(row.get("payload"), {})
        if isinstance(parcel, dict) and parcel.get("tracking_id"):
            parcel["queuedAt"] = row.get("created_at")
            out.append(parcel)
    return out


def decide_gmail_candidate(session_hash: str, tracking_id: str,
                           decision: str) -> bool:
    if decision not in ("approved", "dismissed"):
        return False
    tracking = re.sub(r"[^A-Z0-9-]", "", (tracking_id or "").upper())
    with _db.connection() as conn:
        cur = conn.execute(
            "UPDATE gmail_review_queue SET status=?,updated_at=? "
            "WHERE session_hash=? AND tracking_norm=? AND status='pending'",
            (decision, _now(), session_hash, tracking))
        return bool(cur.rowcount)


def due_gmail_auto_sessions(limit: int = 20) -> list:
    now = _now()
    with _db.connection() as conn:
        rows = conn.fetchall_dicts(
            "SELECT a.session_hash FROM gmail_auto_settings a "
            "JOIN gmail_sessions s ON s.session_hash=a.session_hash "
            "WHERE a.enabled=1 AND s.connected=1 AND s.expires>? "
            "AND (a.next_run_at IS NULL OR a.next_run_at<=?) "
            "ORDER BY COALESCE(a.next_run_at,0) LIMIT ?",
            (now, now, max(1, min(limit, 50))))
    return [r["session_hash"] for r in rows]


def mark_gmail_auto_run(session_hash: str, success: bool) -> None:
    now = _now()
    # Failed sessions retry later, not in a hot loop.
    next_run = now + (24 * 3600 if success else 3600)
    with _db.connection() as conn:
        conn.execute(
            "UPDATE gmail_auto_settings SET last_run_at=?,next_run_at=?,"
            "updated_at=? WHERE session_hash=?",
            (now, next_run, now, session_hash))


# --- Push registration (storage only until provider sending is set up) ----
def push_config() -> dict:
    return {
        "webPushConfigured": bool(os.environ.get("VAPID_PUBLIC_KEY")
                                  and os.environ.get("VAPID_PRIVATE_KEY")),
        "vapidPublicKey": os.environ.get("VAPID_PUBLIC_KEY") or None,
        "nativeSendingConfigured": bool(
            os.environ.get("EXPO_ACCESS_TOKEN")
            or os.environ.get("FCM_SERVER_KEY")
            or os.environ.get("APNS_KEY_ID")),
        "registrationOnlyUntilProviderConfigured": True,
    }


def register_push(user_id: Optional[str], device_id: str, platform: str,
                  subscription: dict) -> dict:
    platform = platform.lower().strip()
    if platform not in ("web", "ios", "android", "expo"):
        raise ValueError("platform")
    payload = _clean_payload(subscription, 12000)
    identity = (payload.get("endpoint") or payload.get("token")
                or payload.get("expoPushToken") or "")
    if not isinstance(identity, str) or len(identity) < 8:
        raise ValueError("subscription")
    endpoint_hash = hashlib.sha256(identity.encode()).hexdigest()
    now = _now()
    with _db.connection() as conn:
        conn.execute(
            "INSERT INTO push_registrations(id,user_id,device_id,platform,"
            "endpoint_hash,payload_enc,created_at,updated_at) "
            "VALUES (?,?,?,?,?,?,?,?) "
            "ON CONFLICT(device_id,platform,endpoint_hash) DO UPDATE SET "
            "user_id=excluded.user_id,payload_enc=excluded.payload_enc,"
            "updated_at=excluded.updated_at",
            (uuid.uuid4().hex, user_id, device_id[:128], platform,
             endpoint_hash,
             _db.encrypt_token(json.dumps(payload, separators=(",", ":"))),
             now, now))
    return {"registered": True, "platform": platform, **push_config()}


def unregister_push(device_id: str, platform: str = "") -> dict:
    with _db.connection() as conn:
        if platform:
            cur = conn.execute(
                "DELETE FROM push_registrations WHERE device_id=? "
                "AND platform=?", (device_id[:128], platform[:20]))
        else:
            cur = conn.execute(
                "DELETE FROM push_registrations WHERE device_id=?",
                (device_id[:128],))
    return {"removed": max(0, cur.rowcount or 0)}


def push_status(user_id: Optional[str], device_id: str = "") -> dict:
    with _db.connection() as conn:
        if user_id:
            row = conn.fetchone_dict(
                "SELECT COUNT(*) AS n FROM push_registrations "
                "WHERE user_id=? OR device_id=?", (user_id, device_id[:128]))
        else:
            row = conn.fetchone_dict(
                "SELECT COUNT(*) AS n FROM push_registrations "
                "WHERE device_id=?", (device_id[:128],))
    return {"registrations": int((row or {}).get("n") or 0),
            **push_config()}


# --- Account cloud records / parcel sync -----------------------------------
def sync_records(user_id: str, kind: str, records: list,
                 since: float = 0) -> dict:
    if kind not in RECORD_KINDS:
        raise ValueError("kind")
    now = _now()
    accepted = 0
    with _db.connection() as conn:
        for item in records[:500]:
            if not isinstance(item, dict):
                continue
            key = str(item.get("key") or item.get("id") or "")[:160]
            if not key:
                continue
            updated = float(item.get("updatedAt") or now)
            deleted = 1 if item.get("deleted") else 0
            payload = _clean_payload(item.get("payload") or {}, 24000)
            existing = conn.fetchone_dict(
                "SELECT updated_at FROM cloud_records WHERE user_id=? "
                "AND kind=? AND record_key=?", (user_id, kind, key))
            # Last-write-wins by client timestamp; stale writes cannot
            # overwrite a newer device copy.
            if existing and float(existing.get("updated_at") or 0) > updated:
                continue
            conn.execute(
                "INSERT INTO cloud_records(user_id,kind,record_key,payload,"
                "updated_at,deleted) VALUES (?,?,?,?,?,?) "
                "ON CONFLICT(user_id,kind,record_key) DO UPDATE SET "
                "payload=excluded.payload,updated_at=excluded.updated_at,"
                "deleted=excluded.deleted",
                (user_id, kind, key,
                 json.dumps(payload, separators=(",", ":")), updated,
                 deleted))
            accepted += 1
        rows = conn.fetchall_dicts(
            "SELECT record_key,payload,updated_at,deleted FROM cloud_records "
            "WHERE user_id=? AND kind=? AND updated_at>? "
            "ORDER BY updated_at LIMIT 1000",
            (user_id, kind, max(0.0, float(since or 0))))
    return {
        "accepted": accepted,
        "serverTime": now,
        "records": [{
            "key": r["record_key"],
            "payload": _json_loads(r.get("payload"), {}),
            "updatedAt": r.get("updated_at"),
            "deleted": bool(r.get("deleted")),
        } for r in rows],
    }


def list_records(user_id: str, kind: str) -> list:
    return sync_records(user_id, kind, [], 0)["records"]


# --- Seller dashboard + hashed API keys ------------------------------------
def _api_key_hash(raw: str) -> str:
    salt = (os.environ.get("API_KEY_HASH_SALT")
            or os.environ.get("TOKEN_ENCRYPTION_KEY")
            or "dacovo-local-api-key").encode()
    return hmac.new(salt, raw.encode(), hashlib.sha256).hexdigest()


def create_api_key(user_id: str, name: str) -> dict:
    raw = "daco_live_" + secrets.token_urlsafe(32)
    key_id = uuid.uuid4().hex
    prefix = raw[:16]
    with _db.connection() as conn:
        count = conn.fetchone_dict(
            "SELECT COUNT(*) AS n FROM seller_api_keys WHERE user_id=? "
            "AND revoked_at IS NULL", (user_id,))
        if int((count or {}).get("n") or 0) >= 10:
            raise ValueError("key limit")
        conn.execute(
            "INSERT INTO seller_api_keys(id,user_id,name,key_hash,prefix,"
            "scopes,created_at,last_used_at,revoked_at) "
            "VALUES (?,?,?,?,?,?,?,?,NULL)",
            (key_id, user_id, (name or "Seller key")[:80],
             _api_key_hash(raw), prefix, "shipments:read,shipments:write",
             _now(), None))
    # Raw key is returned once only; only its HMAC hash is stored.
    return {"id": key_id, "name": (name or "Seller key")[:80],
            "prefix": prefix, "apiKey": raw,
            "scopes": ["shipments:read", "shipments:write"]}


def list_api_keys(user_id: str) -> list:
    with _db.connection() as conn:
        rows = conn.fetchall_dicts(
            "SELECT id,name,prefix,scopes,created_at,last_used_at,"
            "revoked_at FROM seller_api_keys WHERE user_id=? "
            "ORDER BY created_at DESC LIMIT 50", (user_id,))
    return [{**r, "revoked": bool(r.get("revoked_at"))} for r in rows]


def revoke_api_key(user_id: str, key_id: str) -> bool:
    with _db.connection() as conn:
        cur = conn.execute(
            "UPDATE seller_api_keys SET revoked_at=? WHERE id=? "
            "AND user_id=? AND revoked_at IS NULL",
            (_now(), key_id[:64], user_id))
        return bool(cur.rowcount)


def user_for_api_key(raw: Optional[str]) -> Optional[dict]:
    if not raw or len(raw) > 200:
        return None
    with _db.connection() as conn:
        row = conn.fetchone_dict(
            "SELECT k.id AS key_id,k.user_id,k.scopes,u.email,u.name "
            "FROM seller_api_keys k JOIN users u ON u.id=k.user_id "
            "WHERE k.key_hash=? AND k.revoked_at IS NULL",
            (_api_key_hash(raw),))
        if row:
            conn.execute(
                "UPDATE seller_api_keys SET last_used_at=? WHERE id=?",
                (_now(), row["key_id"]))
    return row


def seller_dashboard(user_id: str) -> dict:
    shipments = [r for r in list_records(user_id, "seller_shipment")
                 if not r["deleted"]]
    by_status = {}
    revenue = 0.0
    cod_due = 0.0
    for record in shipments:
        p = record["payload"]
        status = str(p.get("status") or "created")
        by_status[status] = by_status.get(status, 0) + 1
        try:
            revenue += float(str(p.get("amount") or 0).replace(",", ""))
        except ValueError:
            pass
        if status != "delivered":
            try:
                cod_due += float(str(p.get("codAmount") or 0)
                                 .replace(",", ""))
            except ValueError:
                pass
    return {"shipments": len(shipments), "byStatus": by_status,
            "recordedAmount": round(revenue, 2),
            "codDue": round(cod_due, 2),
            "recent": shipments[-20:]}


# --- Referral ---------------------------------------------------------------
def referral_for_user(user_id: str) -> dict:
    with _db.connection() as conn:
        row = conn.fetchone_dict(
            "SELECT code FROM referrals WHERE user_id=?", (user_id,))
        if not row:
            for _ in range(10):
                code = "DACO-" + "".join(
                    secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")
                    for _ in range(6))
                try:
                    conn.execute(
                        "INSERT INTO referrals(code,user_id,created_at) "
                        "VALUES (?,?,?)", (code, user_id, _now()))
                    row = {"code": code}
                    break
                except Exception:
                    continue
        claims = conn.fetchone_dict(
            "SELECT COUNT(*) AS n FROM referral_claims "
            "WHERE referrer_user_id=?", (user_id,))
    return {"code": row["code"] if row else None,
            "joined": int((claims or {}).get("n") or 0),
            "reward": "No cash reward is promised until a funded "
                      "referral programme is announced."}


def claim_referral(user_id: str, code: str) -> dict:
    code = (code or "").strip().upper()[:20]
    with _db.connection() as conn:
        row = conn.fetchone_dict(
            "SELECT user_id FROM referrals WHERE code=?", (code,))
        if not row or row["user_id"] == user_id:
            return {"claimed": False}
        existing = conn.fetchone_dict(
            "SELECT code FROM referral_claims WHERE referred_user_id=?",
            (user_id,))
        if existing:
            return {"claimed": False, "alreadyClaimed": True}
        conn.execute(
            "INSERT INTO referral_claims(referred_user_id,"
            "referrer_user_id,code,created_at) VALUES (?,?,?,?)",
            (user_id, row["user_id"], code, _now()))
    return {"claimed": True}


# --- Teams / roles ------------------------------------------------------------
def _team_role(conn, team_id: str, user: dict) -> Optional[str]:
    row = conn.fetchone_dict(
        "SELECT role FROM team_members WHERE team_id=? AND status='active' "
        "AND (user_id=? OR lower(email)=lower(?))",
        (team_id, user["id"], user.get("email") or ""))
    return row.get("role") if row else None


def create_team(user: dict, name: str) -> dict:
    team_id = uuid.uuid4().hex
    now = _now()
    with _db.connection() as conn:
        conn.execute(
            "INSERT INTO teams(id,owner_user_id,name,created_at) "
            "VALUES (?,?,?,?)",
            (team_id, user["id"], (name or "My team")[:80], now))
        conn.execute(
            "INSERT INTO team_members(team_id,user_id,email,role,status,"
            "created_at) VALUES (?,?,?,?,?,?)",
            (team_id, user["id"], user.get("email"), "owner", "active", now))
    return {"id": team_id, "name": (name or "My team")[:80],
            "role": "owner"}


def list_teams(user: dict) -> list:
    with _db.connection() as conn:
        rows = conn.fetchall_dicts(
            "SELECT t.id,t.name,t.created_at,m.role,m.status FROM teams t "
            "JOIN team_members m ON m.team_id=t.id "
            "WHERE m.user_id=? OR lower(m.email)=lower(?) "
            "ORDER BY t.created_at DESC LIMIT 50",
            (user["id"], user.get("email") or ""))
        out = []
        for row in rows:
            members = conn.fetchall_dicts(
                "SELECT email,role,status FROM team_members "
                "WHERE team_id=? ORDER BY created_at LIMIT 100",
                (row["id"],))
            out.append({**row, "members": members})
    return out


def invite_team_member(user: dict, team_id: str, email: str,
                       role: str) -> Optional[dict]:
    email = (email or "").strip().lower()
    if role not in ("admin", "member", "viewer") or \
            not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise ValueError("invite")
    with _db.connection() as conn:
        actor = _team_role(conn, team_id, user)
        if actor not in ("owner", "admin"):
            return None
        if actor == "admin" and role == "admin":
            return None  # only owner promotes admins
        target = conn.fetchone_dict(
            "SELECT id FROM users WHERE lower(email)=?", (email,))
        conn.execute(
            "INSERT INTO team_members(team_id,user_id,email,role,status,"
            "created_at) VALUES (?,?,?,?,?,?) "
            "ON CONFLICT(team_id,email) DO UPDATE SET "
            "user_id=excluded.user_id,role=excluded.role,"
            "status=CASE WHEN team_members.status='active' "
            "THEN 'active' ELSE 'invited' END",
            (team_id, target.get("id") if target else None, email, role,
             "invited", _now()))
    return {"email": email, "role": role, "status": "invited",
            "note": "They accept in Dacovo after signing in with this "
                    "email. No invite email is sent by this endpoint."}


def accept_team_invite(user: dict, team_id: str) -> bool:
    with _db.connection() as conn:
        cur = conn.execute(
            "UPDATE team_members SET user_id=?,status='active' "
            "WHERE team_id=? AND lower(email)=lower(?) "
            "AND status='invited'",
            (user["id"], team_id, user.get("email") or ""))
        return bool(cur.rowcount)


def team_parcels(user: dict, team_id: str) -> Optional[list]:
    with _db.connection() as conn:
        if not _team_role(conn, team_id, user):
            return None
        rows = conn.fetchall_dicts(
            "SELECT record_key,payload,updated_at,deleted FROM cloud_records "
            "WHERE kind='team_parcel' AND record_key LIKE ? "
            "ORDER BY updated_at DESC LIMIT 500",
            (team_id + ":%",))
    return [{"key": r["record_key"],
             "payload": _json_loads(r.get("payload"), {}),
             "updatedAt": r.get("updated_at"),
             "deleted": bool(r.get("deleted"))} for r in rows]


def upsert_team_parcel(user: dict, team_id: str, parcel: dict) -> Optional[dict]:
    tracking = re.sub(r"[^A-Z0-9-]", "",
                      str(parcel.get("trackingId") or "").upper())
    if len(tracking) < 5:
        raise ValueError("trackingId")
    with _db.connection() as conn:
        role = _team_role(conn, team_id, user)
        if not role:
            return None
        if role == "viewer":
            raise PermissionError("viewer")
    payload = _clean_payload({**parcel, "trackingId": tracking,
                              "teamId": team_id}, 16000)
    # Stored under team owner namespace via a synthetic record key; access
    # is always checked through team_members before read/write.
    with _db.connection() as conn:
        team = conn.fetchone_dict(
            "SELECT owner_user_id FROM teams WHERE id=?", (team_id,))
        if not team:
            return None
        key = f"{team_id}:{tracking}"
        conn.execute(
            "INSERT INTO cloud_records(user_id,kind,record_key,payload,"
            "updated_at,deleted) VALUES (?,?,?,?,?,0) "
            "ON CONFLICT(user_id,kind,record_key) DO UPDATE SET "
            "payload=excluded.payload,updated_at=excluded.updated_at,"
            "deleted=0",
            (team["owner_user_id"], "team_parcel", key,
             json.dumps(payload, separators=(",", ":")), _now()))
    return {"key": key, "payload": payload}
