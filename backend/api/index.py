"""Vercel serverless entry point for the Trackly FastAPI backend.

Same shape as Tunely's working Vercel deploy: project Root Directory =
backend, vercel.json with no rewrites (Vercel's native FastAPI routing).
"""
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlencode

# Vercel's filesystem is read-only except /tmp; SQLite lives there
# (ephemeral: backend parcels reset on cold start until a real DB).
os.environ.setdefault("PARCELTRACK_DB", "/tmp/parcels.db")

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app as _fastapi_app  # noqa: E402


class _PathRestoreMiddleware:
    """If a rewrite ever sends /(.*) -> /api/index?path=$1, restore the
    real path so FastAPI routing sees /api/health etc. Harmless otherwise."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http" and scope.get("path") in ("/api/index", "/api/index.py"):
            qs = parse_qs(scope.get("query_string", b"").decode())
            original = qs.pop("path", [None])[0]
            if original is not None:
                scope = dict(scope)
                scope["path"] = "/" + original.lstrip("/")
                scope["raw_path"] = scope["path"].encode()
                scope["query_string"] = urlencode(qs, doseq=True).encode()
        await self.inner(scope, receive, send)


app = _PathRestoreMiddleware(_fastapi_app)
