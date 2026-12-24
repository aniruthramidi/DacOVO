import os
# Rate limiting has dedicated tests that re-enable it explicitly;
# other API tests would otherwise throttle the shared test client.
os.environ.setdefault("TRACKLY_RATE_LIMITS", "off")

import pytest


@pytest.fixture(autouse=True)
def _clear_tracking_cache():
    try:
        from app import db
        with db.connection() as conn:
            conn.execute("DELETE FROM tracking_cache")
    except Exception:
        pass
    yield
