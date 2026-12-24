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
import hashlib, os, sqlite3, threading, time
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
                           state_ttl: float, sid_enc: str = "") -> None:
    now = time.time()
    with connection() as conn:
        _prune(conn)
        conn.execute(
            "INSERT INTO gmail_sessions(session_hash, connected, created,"
            " expires) VALUES (?,?,?,?)"
            " ON CONFLICT(session_hash) DO UPDATE SET connected=0,"
            " created=excluded.created, expires=excluded.expires"
            if is_postgres() else
            "INSERT OR REPLACE INTO gmail_sessions(session_hash,"
            " connected, created, expires) VALUES (?,?,?,?)",
            (hash_id(sid), 0, now, now + session_ttl))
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
    }


def save_session(sid: str, session: dict) -> None:
    save_session_by_hash(hash_id(sid), session)


def save_session_by_hash(session_hash: str, session: dict) -> None:
    values = (session_hash, 1 if session.get("connected") else 0,
              encrypt_token(session.get("access_token")),
              encrypt_token(session.get("refresh_token")),
              session.get("token_expires"), session.get("email"),
              session.get("created", time.time()),
              session.get("expires", time.time()))
    with connection() as conn:
        _prune(conn)
        if is_postgres():
            conn.execute(
                "INSERT INTO gmail_sessions(session_hash, connected,"
                " access_token, refresh_token, token_expires, email,"
                " created, expires) VALUES (?,?,?,?,?,?,?,?)"
                " ON CONFLICT(session_hash) DO UPDATE SET"
                " connected=excluded.connected,"
                " access_token=excluded.access_token,"
                " refresh_token=excluded.refresh_token,"
                " token_expires=excluded.token_expires,"
                " email=excluded.email, created=excluded.created,"
                " expires=excluded.expires", values)
        else:
            conn.execute(
                "INSERT OR REPLACE INTO gmail_sessions(session_hash,"
                " connected, access_token, refresh_token, token_expires,"
                " email, created, expires) VALUES (?,?,?,?,?,?,?,?)",
                values)


def update_access_token(sid: str, access: str, expires: float) -> None:
    with connection() as conn:
        conn.execute(
            "UPDATE gmail_sessions SET access_token=?, token_expires=?"
            " WHERE session_hash=?",
            (encrypt_token(access), expires, hash_id(sid)))


def delete_session(sid: Optional[str]) -> None:
    if not sid:
        return
    with connection() as conn:
        conn.execute("DELETE FROM gmail_sessions WHERE session_hash=?",
                     (hash_id(sid),))
        conn.execute("DELETE FROM gmail_states WHERE session_hash=?",
                     (hash_id(sid),))
