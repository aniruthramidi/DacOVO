from __future__ import annotations
from typing import Optional
"""Trackly backend. Run: uvicorn app.main:app --reload --port 8000"""
import os, sqlite3, time, uuid
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from .parser import parse_email
from .cities import search_cities, CITIES
from . import ship24, tracking

app = FastAPI(title="Trackly API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
# Cloud Run: only /tmp is reliably writable (K_SERVICE is set there);
# Dockerfile also sets PARCELTRACK_DB=/tmp/parcels.db. Ephemeral either way.
_default_db = ("/tmp/parcels.db" if (os.environ.get("K_SERVICE")
                                     or os.environ.get("VERCEL"))
               else os.path.join(os.path.dirname(__file__), "..", "parcels.db"))
DB = os.environ.get("PARCELTRACK_DB", _default_db)

def db():
    parent = os.path.dirname(os.path.abspath(DB))
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(DB); conn.row_factory = sqlite3.Row
    conn.execute("""CREATE TABLE IF NOT EXISTS parcels(
        id TEXT PRIMARY KEY, tracking_id TEXT, courier TEXT, item TEXT,
        status TEXT, source TEXT, created_at REAL)""")
    return conn

class ParcelIn(BaseModel):
    tracking_id: str; courier: str = "Other"; item: Optional[str] = None
    status: str = "shipped"; source: str = "manual"
class EmailIn(BaseModel):
    subject: str = ""; body: str = ""; sender: str = ""

@app.get("/")
def root():
    return {"ok": True, "service": "trackly-backend",
            "health": "/api/health", "docs": "/docs"}

@app.get("/api/health")
def health():
    return {"ok": True, "service": "trackly-backend",
            "gmailConfigured": bool(os.environ.get("GOOGLE_CLIENT_ID")),
            "ship24Configured": ship24.configured(),
            "tracking": tracking.status()}

@app.get("/api/cities")
def cities(q: str = "", limit: int = 20):
    """Major Indian cities with lat/lng, for map + city picker."""
    return {"cities": search_cities(q, max(1, min(limit, 50))), "total": len(CITIES)}

@app.post("/api/parse-email")
def parse(payload: EmailIn):
    result = parse_email(payload.subject, payload.body, payload.sender)
    if not result:
        raise HTTPException(422, "No tracking ID found in this email")
    return result

@app.get("/api/parcels")
def list_parcels():
    rows = db().execute("SELECT * FROM parcels ORDER BY created_at DESC").fetchall()
    return [dict(r) for r in rows]

@app.post("/api/parcels")
def add_parcel(p: ParcelIn):
    conn = db()
    dup = conn.execute("SELECT id FROM parcels WHERE tracking_id=?", (p.tracking_id,)).fetchone()
    if dup:
        raise HTTPException(409, "Parcel already tracked")
    pid = uuid.uuid4().hex[:12]
    conn.execute("INSERT INTO parcels VALUES (?,?,?,?,?,?,?)",
                 (pid, p.tracking_id, p.courier, p.item, p.status, p.source, time.time()))
    conn.commit()
    return dict(conn.execute("SELECT * FROM parcels WHERE id=?", (pid,)).fetchone())

@app.patch("/api/parcels/{pid}")
def update_parcel(pid: str, p: ParcelIn):
    conn = db()
    cur = conn.execute("UPDATE parcels SET status=?, item=? WHERE id=?", (p.status, p.item, pid))
    conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(404, "Parcel not found")
    return dict(conn.execute("SELECT * FROM parcels WHERE id=?", (pid,)).fetchone())

@app.delete("/api/parcels/{pid}")
def delete_parcel(pid: str):
    conn = db(); cur = conn.execute("DELETE FROM parcels WHERE id=?", (pid,)); conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(404, "Parcel not found")
    return {"deleted": pid}

# --- Gmail OAuth stubs: wire real flow once Google Cloud credentials exist ---
# Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI (Vercel env, never in app)
@app.get("/api/gmail/auth/start")
def gmail_start():
    cid = os.environ.get("GOOGLE_CLIENT_ID")
    if not cid:
        raise HTTPException(503, "Gmail not configured: set GOOGLE_CLIENT_ID/SECRET in backend env vars")
    redirect = os.environ.get("GOOGLE_REDIRECT_URI") or "https://trackly-beta-three.vercel.app/api/gmail/auth/callback"
    scope = "https://www.googleapis.com/auth/gmail.readonly"
    return {"authUrl": "https://accounts.google.com/o/oauth2/v2/auth"
            f"?client_id={cid}&redirect_uri={redirect}&response_type=code"
            f"&scope={scope}&access_type=offline&prompt=consent"}

@app.get("/api/gmail/auth/callback")
def gmail_callback(code: str = ""):
    # TODO: exchange code for tokens (httpx POST oauth2.googleapis.com/token),
    # store refresh token server-side per user, then redirect back to app deep link.
    return {"ok": bool(code), "note": "Stub: token exchange not implemented yet"}

@app.post("/api/gmail/sync")
def gmail_sync():
    # TODO: list messages q="shipped OR tracking OR delivered", fetch each,
    # run parse_email(), insert new parcels, return count.
    raise HTTPException(501, "Gmail sync stub: connect Gmail first (see README)")


# --- Ship24 live tracking (key only in backend/.env: SHIP24_API_KEY) ---
class Ship24TrackIn(BaseModel):
    trackingNumber: str
    courierCode: Optional[str] = None
    courier: Optional[str] = None

def _ship24(fn):
    try:
        return fn()
    except ship24.Ship24Error as e:
        raise HTTPException(e.status, e.message)

@app.get("/api/ship24/status")
def ship24_status():
    return ship24.status()

@app.get("/api/ship24/couriers")
def ship24_couriers():
    return {"couriers": _ship24(lambda: ship24.list_couriers())}

@app.post("/api/ship24/track")
def ship24_track(payload: Ship24TrackIn):
    if len(payload.trackingNumber.strip()) < 5:
        raise HTTPException(422, "trackingNumber too short (Ship24 needs 5-50 chars)")
    return _ship24(lambda: ship24.track(payload.trackingNumber,
                                         payload.courierCode, payload.courier))

@app.get("/api/ship24/track/{tracking_number}")
def ship24_refresh(tracking_number: str):
    # Refresh: search existing tracker results; create first if not found.
    def go():
        try:
            return ship24.get_results_by_number(tracking_number)
        except ship24.Ship24Error as e:
            if e.status == 404:
                return ship24.track(tracking_number)
            raise
    return _ship24(go)


# --- Unified live tracking: Trace -> Ship24 -> LastScanned fallback ---
# Keys only in backend/.env: TRACE_API_KEY / SHIP24_API_KEY /
# LASTSCANNED_API_KEY. Order via TRACKING_PROVIDERS. Old /api/ship24/*
# routes above keep working.
class TrackingTrackIn(BaseModel):
    trackingNumber: str
    courierCode: Optional[str] = None
    courier: Optional[str] = None
    provider: Optional[str] = None

def _tracking(fn):
    try:
        return fn()
    except tracking.TrackingError as e:
        raise HTTPException(e.status, e.message)

@app.get("/api/tracking/status")
def tracking_status():
    return tracking.status()

@app.post("/api/tracking/track")
def tracking_track(payload: TrackingTrackIn):
    if len(payload.trackingNumber.strip()) < 5:
        raise HTTPException(422, "trackingNumber too short (needs 5+ chars)")
    return _tracking(lambda: tracking.track(
        payload.trackingNumber, payload.courierCode, payload.courier,
        payload.provider))

@app.get("/api/tracking/track/{tracking_number}")
def tracking_refresh(tracking_number: str, courier: Optional[str] = None):
    return _tracking(lambda: tracking.track(tracking_number,
                                             courier_name=courier))
