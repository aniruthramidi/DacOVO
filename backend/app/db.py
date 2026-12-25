from __future__ import annotations
from typing import Optional
"""Database layer: Postgres (persistent) with SQLite fallback.

Set DATABASE_URL to a Postgres URI (Supabase/Neon free tiers work) and
Gmail sessions + backend parcels survive restarts/cold starts. Without
it, SQLite in /tmp on Vercel/Cloud Run (ephemeral — current behaviour,
keeps the live deployment working until DATABASE_URL is added).

Supabase: use the *transaction pooler* URI (Connect button in the
dashboard, port 6543) — serverless functions open many short-lived
connections and the pooler is built for that. Prepared statements are
disabled because transaction-mode pooling cannot keep them.

Gmail tokens are encrypted at rest with Fernet when
TOKEN_ENCRYPTION_KEY is set (generate one, keep it only in Vercel env
vars — see README). Session/state ids are always stored SHA-256
hashed, so a database leak does not hand out usable session ids.
"""
import hashlib, hmac, json, os, sqlite3, threading, time
from contextlib import contextmanager

PARCEL_COLUMNS = (
    "id", "tracking_id", "courier", "item", "status", "source",
    "created_at", "store", "order_id", "seller", "quantity", "amount",
    "cod_amount", "expected_delivery", "email_subject", "email_date",
    "product_image_url",
)

_schema_lock = threading.Lock()
_schema_ready = set()


def database_url() -> str:
    return (os.environ.get("DATABASE_URL") or "").strip()


def is_postgres() -> bool:
    url = database_url().lower()
    return url.startswith(("postgres://", "postgresql://"))


def _pg_url() -> str:
    url = database_url()
    if url.lower().startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    return url


def sqlite_path() -> str:
    explicit = (os.environ.get("PARCELTRACK_DB") or "").strip()
    if explicit:
        return explicit
    if os.environ.get("K_SERVICE") or os.environ.get("VERCEL"):
        return "/tmp/parcels.db"  # only /tmp is writable there
    return os.path.join(os.path.dirname(__file__), "..", "parcels.db")


def _backend_key() -> str:
    if is_postgres():
        return "pg:" + hashlib.sha256(_pg_url().encode()).hexdigest()
    return "sqlite:" + os.path.abspath(sqlite_path())


def _translate(sql: str) -> str:
    """Internal SQL uses ? placeholders; psycopg wants %s."""
    return sql.replace("?", "%s") if is_postgres() else sql


class _Conn:
    """Thin wrapper so callers use one API for sqlite3 and psycopg."""

    def __init__(self, raw):
        self.raw = raw

    def execute(self, sql, params=()):
        cur = self.raw.execute(_translate(sql), tuple(params))
        return cur

    def fetchone_dict(self, sql, params=()):
        cur = self.execute(sql, params)
        row = cur.fetchone()
        if row is None:
            return None
        if isinstance(row, dict):
            return row
        cols = [d[0] for d in cur.description]
        return dict(zip(cols, row))

    def fetchall_dicts(self, sql, params=()):
        cur = self.execute(sql, params)
        rows = cur.fetchall()
        if rows and isinstance(rows[0], dict):
            return rows
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, r)) for r in rows]


def _connect_raw():
    if is_postgres():
        import psycopg
        from psycopg.rows import dict_row
        return psycopg.connect(
            _pg_url(), row_factory=dict_row, connect_timeout=10,
            prepare_threshold=None,  # transaction pooler safe
            autocommit=False)
    path = sqlite_path()
    parent = os.path.dirname(os.path.abspath(path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def _ddl() -> list:
    real = "DOUBLE PRECISION" if is_postgres() else "REAL"
    return [
        """CREATE TABLE IF NOT EXISTS parcels(
            id TEXT PRIMARY KEY, tracking_id TEXT, courier TEXT,
            item TEXT, status TEXT, source TEXT, created_at %s,
            store TEXT, order_id TEXT, seller TEXT, quantity INTEGER,
            amount TEXT, cod_amount TEXT, expected_delivery TEXT,
            email_subject TEXT, email_date TEXT,
            product_image_url TEXT)""" % real,
        """CREATE TABLE IF NOT EXISTS gmail_sessions(
            session_hash TEXT PRIMARY KEY, connected INTEGER,
            access_token TEXT, refresh_token TEXT,
            token_expires %s, email TEXT, created %s, expires %s)"""
        % (real, real, real),
        """CREATE TABLE IF NOT EXISTS gmail_states(
            state_hash TEXT PRIMARY KEY, session_hash TEXT,
            sid_enc TEXT, expires %s)""" % real,
        "CREATE INDEX IF NOT EXISTS idx_parcels_tracking "
        "ON parcels(tracking_id)",
        "CREATE INDEX IF NOT EXISTS idx_gmail_sessions_expires "
        "ON gmail_sessions(expires)",
        """CREATE TABLE IF NOT EXISTS rate_limit_events(
            bucket_hash TEXT, created_at %s)""" % real,
        "CREATE INDEX IF NOT EXISTS idx_rate_limit_bucket_time "
        "ON rate_limit_events(bucket_hash, created_at)",
        """CREATE TABLE IF NOT EXISTS tracking_cache(
            cache_key TEXT PRIMARY KEY, status_code INTEGER,
            payload TEXT, expires_at %s)""" % real,
        """CREATE TABLE IF NOT EXISTS audit_log(
            created_at %s, ip_hash TEXT, method TEXT,
            path_template TEXT, status_code INTEGER)""" % real,
        "CREATE INDEX IF NOT EXISTS idx_audit_created "
        "ON audit_log(created_at)",
        # v1.4.0 account/platform tables.
        """CREATE TABLE IF NOT EXISTS gmail_auto_settings(
            session_hash TEXT PRIMARY KEY, enabled INTEGER,
            last_run_at %s, next_run_at %s, updated_at %s)"""
        % (real, real, real),
        """CREATE TABLE IF NOT EXISTS gmail_review_queue(
            id TEXT PRIMARY KEY, session_hash TEXT, tracking_norm TEXT,
            payload TEXT, status TEXT, created_at %s, updated_at %s,
            UNIQUE(session_hash,tracking_norm))""" % (real, real),
        "CREATE INDEX IF NOT EXISTS idx_gmail_queue_pending "
        "ON gmail_review_queue(session_hash,status,updated_at)",
        """CREATE TABLE IF NOT EXISTS push_registrations(
            id TEXT PRIMARY KEY, user_id TEXT, device_id TEXT,
            platform TEXT, endpoint_hash TEXT, payload_enc TEXT,
            created_at %s, updated_at %s,
            UNIQUE(device_id,platform,endpoint_hash))""" % (real, real),
        """CREATE TABLE IF NOT EXISTS cloud_records(
            user_id TEXT, kind TEXT, record_key TEXT, payload TEXT,
            updated_at %s, deleted INTEGER,
            PRIMARY KEY(user_id,kind,record_key))""" % real,
        "CREATE INDEX IF NOT EXISTS idx_cloud_records_sync "
        "ON cloud_records(user_id,kind,updated_at)",
        """CREATE TABLE IF NOT EXISTS seller_api_keys(
            id TEXT PRIMARY KEY, user_id TEXT, name TEXT, key_hash TEXT,
            prefix TEXT, scopes TEXT, created_at %s, last_used_at %s,
            revoked_at %s)""" % (real, real, real),
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_seller_key_hash "
        "ON seller_api_keys(key_hash)",
        """CREATE TABLE IF NOT EXISTS referrals(
            code TEXT PRIMARY KEY, user_id TEXT UNIQUE, created_at %s)"""
        % real,
        """CREATE TABLE IF NOT EXISTS referral_claims(
            referred_user_id TEXT PRIMARY KEY, referrer_user_id TEXT,
            code TEXT, created_at %s)""" % real,
        """CREATE TABLE IF NOT EXISTS teams(
            id TEXT PRIMARY KEY, owner_user_id TEXT, name TEXT,
            created_at %s)""" % real,
        """CREATE TABLE IF NOT EXISTS team_members(
            team_id TEXT, user_id TEXT, email TEXT, role TEXT,
            status TEXT, created_at %s, UNIQUE(team_id,email))""" % real,
    ]


def _migrate_parcel_columns(conn: _Conn) -> None:
    """Old SQLite DBs predate the order-detail columns; add in place."""
    if is_postgres():
        for col in PARCEL_COLUMNS:
            if col in ("id", "tracking_id", "courier", "item", "status",
                       "source", "created_at"):
                continue
            kind = "INTEGER" if col == "quantity" else "TEXT"
            conn.execute(
                "ALTER TABLE parcels ADD COLUMN IF NOT EXISTS "
                f"{col} {kind}")
        return
    existing = {row[1] for row in
                conn.execute("PRAGMA table_info(parcels)").fetchall()}
    for col in PARCEL_COLUMNS:
        if col not in existing:
            kind = "INTEGER" if col == "quantity" else "TEXT"
            if col == "created_at":
                kind = "REAL"
            conn.execute(f"ALTER TABLE parcels ADD COLUMN {col} {kind}")


def ensure_schema(conn: _Conn) -> None:
    key = _backend_key()
    if key in _schema_ready:
        return
    with _schema_lock:
        if key in _schema_ready:
            return
        for statement in _ddl():
            conn.execute(statement)
        _migrate_parcel_columns(conn)
        if is_postgres():
            conn.execute("ALTER TABLE gmail_states ADD COLUMN"
                         " IF NOT EXISTS sid_enc TEXT")
        else:
            cols = {r[1] for r in conn.execute(
                "PRAGMA table_info(gmail_states)").fetchall()}
            if "sid_enc" not in cols:
                conn.execute(
                    "ALTER TABLE gmail_states ADD COLUMN sid_enc TEXT")
        if is_postgres():
            conn.execute("ALTER TABLE parcels ADD COLUMN IF NOT EXISTS"
                         " owner_hash TEXT")
        else:
            cols = {r[1] for r in conn.execute(
                "PRAGMA table_info(parcels)").fetchall()}
            if "owner_hash" not in cols:
                conn.execute(
                    "ALTER TABLE parcels ADD COLUMN owner_hash TEXT")
        # Session rotation: device-secret hash + rotated-to pointer.
        for col in ("device_secret_hash", "rotated_to_enc"):
            if is_postgres():
                conn.execute("ALTER TABLE gmail_sessions ADD COLUMN"
                             f" IF NOT EXISTS {col} TEXT")
            else:
                cols = {r[1] for r in conn.execute(
                    "PRAGMA table_info(gmail_sessions)").fetchall()}
                if col not in cols:
                    conn.execute("ALTER TABLE gmail_sessions ADD COLUMN"
                                 f" {col} TEXT")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_parcels_owner "
            "ON parcels(owner_hash)")
        conn.raw.commit()
        _schema_ready.add(key)


@contextmanager
def connection():
    raw = _connect_raw()
    conn = _Conn(raw)
    try:
        ensure_schema(conn)
        yield conn
        raw.commit()
    except Exception:
        try:
            raw.rollback()
        except Exception:
            pass
        raise
    finally:
        raw.close()


def status() -> dict:
    """Health info — never includes the URL or any credential."""
    pg = is_postgres()
    info = {"database": "postgres" if pg else "sqlite",
            "persistent": pg,
            "tokenEncryption": token_encryption_configured()}
    try:
        with connection() as conn:
            conn.execute("SELECT 1").fetchone()
        info["databaseReachable"] = True
    except Exception:
        info["databaseReachable"] = False
    return info


# --- token encryption at rest (Fernet) ------------------------------------
def _fernet_keys() -> list:
    raw = (os.environ.get("TOKEN_ENCRYPTION_KEY") or "").strip()
    return [k.strip() for k in raw.split(",") if k.strip()]


def token_encryption_configured() -> bool:
    return bool(_fernet_keys())


def _cipher():
    keys = _fernet_keys()
    if not keys:
        return None
    from cryptography.fernet import Fernet, MultiFernet
    # First key encrypts; extra keys only decrypt (rotation).
    return MultiFernet([Fernet(k.encode()) for k in keys])


def encrypt_token(value: Optional[str]) -> Optional[str]:
    if not value:
        return value
    cipher = _cipher()
    if cipher is None:
        return value  # documented: set TOKEN_ENCRYPTION_KEY in prod
    return "enc:" + cipher.encrypt(value.encode()).decode()


def decrypt_token(value: Optional[str]) -> Optional[str]:
    if not value or not value.startswith("enc:"):
        return value
    cipher = _cipher()
    if cipher is None:
        return None  # key removed: token unusable, force reconnect
    try:
        return cipher.decrypt(value[4:].encode()).decode()
    except Exception:
        return None


def hash_id(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


# --- Gmail sessions/states --------------------------------------------------
def _prune(conn: _Conn) -> None:
    now = time.time()
    conn.execute("DELETE FROM gmail_states WHERE expires <= ?", (now,))
    conn.execute("DELETE FROM gmail_sessions WHERE expires <= ?", (now,))


def create_pending_session(sid: str, state: str, session_ttl: float,
                           state_ttl: float, sid_enc: str = "",
                           device_secret_hash: str = "") -> None:
    now = time.time()
    with connection() as conn:
        _prune(conn)
        conn.execute(
            "INSERT INTO gmail_sessions(session_hash, connected, created,"
            " expires, device_secret_hash) VALUES (?,?,?,?,?)"
            " ON CONFLICT(session_hash) DO UPDATE SET connected=0,"
            " created=excluded.created, expires=excluded.expires,"
            " device_secret_hash=excluded.device_secret_hash"
            if is_postgres() else
            "INSERT OR REPLACE INTO gmail_sessions(session_hash,"
            " connected, created, expires, device_secret_hash)"
            " VALUES (?,?,?,?,?)",
            (hash_id(sid), 0, now, now + session_ttl,
             device_secret_hash or None))
        conn.execute(
            "INSERT INTO gmail_states(state_hash, session_hash, sid_enc,"
            " expires) VALUES (?,?,?,?)"
            " ON CONFLICT(state_hash) DO UPDATE SET"
            " session_hash=excluded.session_hash,"
            " sid_enc=excluded.sid_enc, expires=excluded.expires",
            (hash_id(state), hash_id(sid), sid_enc, now + state_ttl))


def consume_state(state: str) -> Optional[dict]:
    """Single-use: delete the state, return {session_hash, sid_enc}."""
    if not state:
        return None
    with connection() as conn:
        _prune(conn)
        row = conn.fetchone_dict(
            "SELECT session_hash, sid_enc FROM gmail_states"
            " WHERE state_hash=?",
            (hash_id(state),))
        if not row:
            return None
        conn.execute("DELETE FROM gmail_states WHERE state_hash=?",
                     (hash_id(state),))
        return row


def get_session_by_hash(session_hash: str) -> Optional[dict]:
    with connection() as conn:
        _prune(conn)
        row = conn.fetchone_dict(
            "SELECT * FROM gmail_sessions WHERE session_hash=?",
            (session_hash,))
    return _session_dict(row)


def get_session(sid: Optional[str]) -> Optional[dict]:
    if not sid:
        return None
    return get_session_by_hash(hash_id(sid))


def _session_dict(row: Optional[dict]) -> Optional[dict]:
    if not row:
        return None
    return {
        "connected": bool(row.get("connected")),
        "access_token": decrypt_token(row.get("access_token")),
        "refresh_token": decrypt_token(row.get("refresh_token")),
        "token_expires": row.get("token_expires") or 0,
        "email": row.get("email"),
        "created": row.get("created"),
        "expires": row.get("expires"),
        "device_secret_hash": row.get("device_secret_hash"),
        "rotated_to_enc": row.get("rotated_to_enc"),
    }


def save_session(sid: str, session: dict) -> None:
    save_session_by_hash(hash_id(sid), session)


def save_session_by_hash(session_hash: str, session: dict) -> None:
    values = (session_hash, 1 if session.get("connected") else 0,
              encrypt_token(session.get("access_token")),
              encrypt_token(session.get("refresh_token")),
              session.get("token_expires"), session.get("email"),
              session.get("created", time.time()),
              session.get("expires", time.time()),
              session.get("device_secret_hash"))
    with connection() as conn:
        _prune(conn)
        if is_postgres():
            conn.execute(
                "INSERT INTO gmail_sessions(session_hash, connected,"
                " access_token, refresh_token, token_expires, email,"
                " created, expires, device_secret_hash, rotated_to_enc)"
                " VALUES (?,?,?,?,?,?,?,?,?,NULL)"
                " ON CONFLICT(session_hash) DO UPDATE SET"
                " connected=excluded.connected,"
                " rotated_to_enc=NULL,"
                " access_token=excluded.access_token,"
                " refresh_token=excluded.refresh_token,"
                " token_expires=excluded.token_expires,"
                " email=excluded.email, created=excluded.created,"
                " expires=excluded.expires,"
                " device_secret_hash=excluded.device_secret_hash",
                values)
        else:
            conn.execute(
                "INSERT OR REPLACE INTO gmail_sessions(session_hash,"
                " connected, access_token, refresh_token, token_expires,"
                " email, created, expires, device_secret_hash,"
                " rotated_to_enc) VALUES (?,?,?,?,?,?,?,?,?,NULL)",
                values)


def update_access_token(sid: str, access: str, expires: float) -> None:
    with connection() as conn:
        conn.execute(
            "UPDATE gmail_sessions SET access_token=?, token_expires=?"
            " WHERE session_hash=?",
            (encrypt_token(access), expires, hash_id(sid)))


def update_access_token_by_hash(session_hash: str, access: str,
                                expires: float) -> None:
    with connection() as conn:
        conn.execute(
            "UPDATE gmail_sessions SET access_token=?, token_expires=? "
            "WHERE session_hash=?",
            (encrypt_token(access), expires, session_hash))


def delete_session(sid: Optional[str]) -> None:
    if not sid:
        return
    with connection() as conn:
        conn.execute("DELETE FROM gmail_sessions WHERE session_hash=?",
                     (hash_id(sid),))
        conn.execute("DELETE FROM gmail_states WHERE session_hash=?",
                     (hash_id(sid),))


def rotate_session(old_sid: str, new_sid: str, session: dict,
                   new_sid_enc: str, claim_ttl: float = 600) -> None:
    """Move a session to a fresh id on login (fixation defence).

    Parcels bound to the old owner hash migrate to the new one. The
    old row becomes a short-lived tombstone holding only the encrypted
    new id + device-secret hash, claimable once by the app that
    started sign-in (see claim_rotated_session)."""
    save_session(new_sid, session)
    now = time.time()
    with connection() as conn:
        conn.execute(
            "UPDATE parcels SET owner_hash=? WHERE owner_hash=?",
            (hash_id(new_sid), hash_id(old_sid)))
        conn.execute(
            "UPDATE gmail_sessions SET connected=0, access_token=NULL,"
            " refresh_token=NULL, token_expires=NULL, email=NULL,"
            " expires=?, rotated_to_enc=? WHERE session_hash=?",
            (now + claim_ttl, new_sid_enc, hash_id(old_sid)))


def claim_rotated_session(old_sid: str,
                          device_secret: Optional[str]) -> Optional[str]:
    """One-time claim of a rotated session id. Requires the device
    secret presented when sign-in started; constant-time compare.
    Returns the encrypted new sid, or None (generic failure)."""
    if not old_sid or not device_secret:
        return None
    with connection() as conn:
        _prune(conn)
        row = conn.fetchone_dict(
            "SELECT device_secret_hash, rotated_to_enc"
            " FROM gmail_sessions WHERE session_hash=?",
            (hash_id(old_sid),))
        if not row or not row.get("rotated_to_enc"):
            return None
        presented = hash_id(device_secret)
        stored = row.get("device_secret_hash") or ""
        if not hmac.compare_digest(presented, stored):
            return None
        conn.execute("DELETE FROM gmail_sessions WHERE session_hash=?",
                     (hash_id(old_sid),))
        return row["rotated_to_enc"]


# --- abuse controls / cache / audit / privacy ------------------------------
def _hash_key(value: str) -> str:
    salt = (os.environ.get("RATE_LIMIT_SALT")
            or os.environ.get("TOKEN_ENCRYPTION_KEY")
            or os.environ.get("GOOGLE_CLIENT_SECRET")
            or "trackly-local-rate-limit").encode()
    return hmac.new(salt, value.encode(), hashlib.sha256).hexdigest()


def rate_limit_hit(bucket: str, limit: int, window_seconds: int):
    """Sliding-window limiter. Returns (allowed, retry_after_seconds).

    Events live in Postgres when DATABASE_URL is set (shared across
    serverless instances), otherwise the local SQLite fallback. Only an
    HMAC of the bucket (IP/session/endpoint) is stored — never raw IPs,
    session ids, tracking IDs, or email addresses.
    """
    if limit <= 0:
        return True, 0
    now = time.time()
    cutoff = now - window_seconds
    key = _hash_key(bucket)
    with connection() as conn:
        if is_postgres():
            # Serialize same-bucket checks across instances.
            conn.execute("SELECT pg_advisory_xact_lock(hashtext(?))", (key,))
        conn.execute(
            "DELETE FROM rate_limit_events WHERE bucket_hash=? "
            "AND created_at<=?", (key, cutoff))
        row = conn.fetchone_dict(
            "SELECT COUNT(*) AS n, MIN(created_at) AS oldest "
            "FROM rate_limit_events WHERE bucket_hash=?", (key,))
        count = int((row or {}).get("n") or 0)
        if count >= limit:
            oldest = float((row or {}).get("oldest") or now)
            return False, max(1, int(oldest + window_seconds - now) + 1)
        conn.execute(
            "INSERT INTO rate_limit_events(bucket_hash, created_at) "
            "VALUES (?,?)", (key, now))
        # Opportunistic global retention (bounded, indexed by time via
        # bucket cleanup above; audit/cache pruned in audit()).
        if int(now) % 97 == 0:
            conn.execute(
                "DELETE FROM rate_limit_events WHERE created_at<=?",
                (now - 86400,))
    return True, 0


def tracking_cache_get(cache_key: str):
    key = _hash_key("tracking:" + cache_key)
    with connection() as conn:
        row = conn.fetchone_dict(
            "SELECT status_code, payload, expires_at FROM tracking_cache "
            "WHERE cache_key=?", (key,))
        if not row or float(row.get("expires_at") or 0) <= time.time():
            if row:
                conn.execute(
                    "DELETE FROM tracking_cache WHERE cache_key=?", (key,))
            return None
        try:
            return int(row["status_code"]), json.loads(row["payload"])
        except Exception:
            return None


def tracking_cache_set(cache_key: str, status_code: int, payload: dict,
                       ttl_seconds: int) -> None:
    key = _hash_key("tracking:" + cache_key)
    values = (key, int(status_code),
              json.dumps(payload, separators=(",", ":"))[:200000],
              time.time() + ttl_seconds)
    with connection() as conn:
        conn.execute(
            "INSERT INTO tracking_cache(cache_key, status_code, payload,"
            " expires_at) VALUES (?,?,?,?)"
            " ON CONFLICT(cache_key) DO UPDATE SET"
            " status_code=excluded.status_code,"
            " payload=excluded.payload,"
            " expires_at=excluded.expires_at", values)


def audit(ip: str, method: str, path_template: str, status_code: int) -> None:
    """Privacy-safe audit: hashed IP + route template + status only."""
    try:
        now = time.time()
        with connection() as conn:
            conn.execute(
                "INSERT INTO audit_log(created_at, ip_hash, method,"
                " path_template, status_code) VALUES (?,?,?,?,?)",
                (now, _hash_key("ip:" + (ip or "unknown")),
                 method[:10], path_template[:120], int(status_code)))
            if int(now) % 101 == 0:
                conn.execute("DELETE FROM audit_log WHERE created_at<=?",
                             (now - 30 * 86400,))
                conn.execute(
                    "DELETE FROM tracking_cache WHERE expires_at<=?",
                    (now,))
    except Exception:
        pass  # auditing must never break the request


def parcels_for_owner(owner_hash: str) -> list:
    with connection() as conn:
        return conn.fetchall_dicts(
            "SELECT * FROM parcels WHERE owner_hash=? "
            "ORDER BY created_at DESC LIMIT 500", (owner_hash,))


def delete_user_data(sid: str) -> dict:
    owner = hash_id(sid)
    with connection() as conn:
        parcels = conn.execute(
            "DELETE FROM parcels WHERE owner_hash=?", (owner,)).rowcount
        sessions = conn.execute(
            "DELETE FROM gmail_sessions WHERE session_hash=?",
            (owner,)).rowcount
        states = conn.execute(
            "DELETE FROM gmail_states WHERE session_hash=?",
            (owner,)).rowcount
        conn.execute(
            "DELETE FROM gmail_auto_settings WHERE session_hash=?",
            (owner,))
        conn.execute(
            "DELETE FROM gmail_review_queue WHERE session_hash=?",
            (owner,))
    return {"parcelsDeleted": max(0, parcels or 0),
            "sessionDeleted": bool(sessions), "statesDeleted": max(0, states or 0)}
