import os, sqlite3, sys, time, types
os.environ.setdefault("PARCELTRACK_DB", "/tmp/trackly_test_db.db")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from cryptography.fernet import Fernet
from app import db


def _sqlite_env(monkeypatch, tmp_path):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("TOKEN_ENCRYPTION_KEY", raising=False)
    path = str(tmp_path / "t.db")
    monkeypatch.setenv("PARCELTRACK_DB", path)
    db._schema_ready.clear()
    return path


def test_sqlite_fallback_status_and_schema_idempotent(monkeypatch, tmp_path):
    _sqlite_env(monkeypatch, tmp_path)
    assert db.is_postgres() is False
    for _ in range(2):  # schema creation must be idempotent
        with db.connection() as conn:
            tables = {r["name"] for r in conn.fetchall_dicts(
                "SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"parcels", "gmail_sessions", "gmail_states"} <= tables
    status = db.status()
    assert status["database"] == "sqlite"
    assert status["persistent"] is False
    assert status["databaseReachable"] is True


def test_session_ids_hashed_and_state_single_use(monkeypatch, tmp_path):
    path = _sqlite_env(monkeypatch, tmp_path)
    db.create_pending_session("raw-sid-123", "raw-state-456", 3600, 600,
                              sid_enc="encrypted-blob")
    raw = sqlite3.connect(path)
    rows = raw.execute(
        "SELECT session_hash FROM gmail_sessions").fetchall()
    states = raw.execute(
        "SELECT state_hash, session_hash, sid_enc"
        " FROM gmail_states").fetchall()
    assert rows[0][0] == db.hash_id("raw-sid-123")
    assert "raw-sid-123" not in str(rows) + str(states)
    assert "raw-state-456" not in str(states)
    entry = db.consume_state("raw-state-456")
    assert entry["session_hash"] == db.hash_id("raw-sid-123")
    assert entry["sid_enc"] == "encrypted-blob"
    assert db.consume_state("raw-state-456") is None  # replay rejected


def test_tokens_encrypted_at_rest_with_key(monkeypatch, tmp_path):
    path = _sqlite_env(monkeypatch, tmp_path)
    monkeypatch.setenv("TOKEN_ENCRYPTION_KEY",
                       Fernet.generate_key().decode())
    db.save_session("sid1", {
        "connected": True, "access_token": "access-secret",
        "refresh_token": "refresh-secret",
        "token_expires": time.time() + 3600, "email": "a@b.c",
        "created": time.time(), "expires": time.time() + 86400})
    stored = sqlite3.connect(path).execute(
        "SELECT access_token, refresh_token FROM gmail_sessions"
    ).fetchone()
    assert stored[0].startswith("enc:") and "access-secret" not in stored[0]
    assert "refresh-secret" not in stored[1]
    session = db.get_session("sid1")
    assert session["access_token"] == "access-secret"
    assert session["refresh_token"] == "refresh-secret"
    assert session["email"] == "a@b.c"
    assert db.status()["tokenEncryption"] is True
    # Key removed -> encrypted tokens unusable, forces reconnect.
    monkeypatch.delenv("TOKEN_ENCRYPTION_KEY")
    assert db.get_session("sid1")["access_token"] is None


def test_expired_sessions_pruned_and_delete(monkeypatch, tmp_path):
    _sqlite_env(monkeypatch, tmp_path)
    db.save_session("old", {"connected": True,
                            "expires": time.time() - 10,
                            "created": time.time() - 100})
    assert db.get_session("old") is None
    db.save_session("live", {"connected": True,
                             "expires": time.time() + 3600,
                             "created": time.time()})
    assert db.get_session("live")["connected"] is True
    db.delete_session("live")
    assert db.get_session("live") is None


def test_postgres_url_normalized_and_status_no_leak(monkeypatch):
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgres://user:s3cret@db.example.com:6543/postgres")
    assert db.is_postgres() is True
    assert db._pg_url().startswith("postgresql://")
    assert db._translate("SELECT * FROM t WHERE id=?") == \
        "SELECT * FROM t WHERE id=%s"
    ddl = " ".join(db._ddl())
    assert "DOUBLE PRECISION" in ddl  # epoch floats need 8 bytes
    assert "gmail_sessions" in ddl and "gmail_states" in ddl


def test_postgres_layer_mocked(monkeypatch):
    """Mock psycopg: verify pooler-safe connect kwargs + DDL + upsert."""
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql://user:s3cret@pooler.example.com:6543/postgres")
    monkeypatch.delenv("TOKEN_ENCRYPTION_KEY", raising=False)
    db._schema_ready.clear()
    calls = {"connect": None, "sql": []}

    class FakeCursor:
        rowcount = 1
        description = [("session_hash",), ("connected",),
                       ("access_token",), ("refresh_token",),
                       ("token_expires",), ("email",), ("created",),
                       ("expires",)]

        def fetchone(self):
            return {"session_hash": "h", "connected": 1,
                    "access_token": "a", "refresh_token": "r",
                    "token_expires": 0, "email": "a@b.c",
                    "created": 1, "expires": 9999999999}

        def fetchall(self):
            return []

    class FakeConn:
        def execute(self, sql, params=()):
            calls["sql"].append((sql, params))
            return FakeCursor()

        def commit(self):
            pass

        def rollback(self):
            pass

        def close(self):
            pass

    fake = types.ModuleType("psycopg")
    fake_rows = types.ModuleType("psycopg.rows")
    fake_rows.dict_row = object()
    fake.rows = fake_rows

    def fake_connect(url, **kwargs):
        calls["connect"] = (url, kwargs)
        return FakeConn()

    fake.connect = fake_connect
    monkeypatch.setitem(sys.modules, "psycopg", fake)
    monkeypatch.setitem(sys.modules, "psycopg.rows", fake_rows)

    db.save_session("sid9", {"connected": True, "access_token": "a",
                             "refresh_token": "r", "email": "a@b.c",
                             "created": 1, "expires": 9999999999})
    url, kwargs = calls["connect"]
    assert url.startswith("postgresql://")
    assert kwargs["prepare_threshold"] is None  # txn pooler safe
    sql_text = " ".join(s for s, _ in calls["sql"])
    assert "CREATE TABLE IF NOT EXISTS gmail_sessions" in sql_text
    assert "ON CONFLICT(session_hash) DO UPDATE" in sql_text
    assert "%s" in sql_text and "?" not in sql_text
    # Raw sid never sent to Postgres, only its hash.
    all_params = str([p for _, p in calls["sql"]])
    assert "sid9" not in all_params
    assert db.hash_id("sid9") in all_params

    status = db.status()
    assert status["database"] == "postgres"
    assert status["persistent"] is True
    assert "s3cret" not in str(status)  # URL/credentials never leak
    db._schema_ready.clear()
