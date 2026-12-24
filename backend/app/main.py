from __future__ import annotations
from typing import Optional
"""Trackly backend. Run: uvicorn app.main:app --reload --port 8000"""
import os, sqlite3, time, uuid
import html as _html
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse
from pydantic import BaseModel
from .parser import parse_email
from .cities import search_cities, CITIES
from . import gmail, ship24, tracking

COPYRIGHT = "© 2026 Aniruth Reddy. All rights reserved."
# Integration/API docs are not public pages: no Swagger/ReDoc/OpenAPI.
app = FastAPI(title="Trackly", docs_url=None, redoc_url=None,
              openapi_url=None)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.middleware("http")
async def _noindex(request, call_next):
    response = await call_next(request)
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    return response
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
    # Order-detail columns (added later; migrate old DBs in place).
    existing = {row[1] for row in conn.execute("PRAGMA table_info(parcels)")}
    for column in ("store", "order_id", "seller", "amount", "cod_amount",
                   "expected_delivery", "email_subject", "email_date",
                   "product_image_url"):
        if column not in existing:
            conn.execute(f"ALTER TABLE parcels ADD COLUMN {column} TEXT")
    if "quantity" not in existing:
        conn.execute("ALTER TABLE parcels ADD COLUMN quantity INTEGER")
    return conn

class ParcelIn(BaseModel):
    tracking_id: str; courier: str = "Other"; item: Optional[str] = None
    status: str = "shipped"; source: str = "manual"
    store: Optional[str] = None; order_id: Optional[str] = None
    seller: Optional[str] = None; quantity: Optional[int] = None
    amount: Optional[str] = None; cod_amount: Optional[str] = None
    expected_delivery: Optional[str] = None
    email_subject: Optional[str] = None; email_date: Optional[str] = None
    product_image_url: Optional[str] = None
class EmailIn(BaseModel):
    subject: str = ""; body: str = ""; sender: str = ""
    html: str = ""; email_date: Optional[str] = None

@app.get("/")
def root():
    return {"ok": True, "service": "Trackly", "copyright": COPYRIGHT}

@app.get("/robots.txt")
def robots():
    return PlainTextResponse("User-agent: *\nDisallow: /\n")

@app.get("/api/health")
def health():
    return {"ok": True, "service": "Trackly", "copyright": COPYRIGHT,
            "gmailConfigured": gmail.configured(),
            "gmailMissing": gmail.missing_env(),
            "ship24Configured": ship24.configured(),
            "tracking": tracking.status()}

@app.get("/api/cities")
def cities(q: str = "", limit: int = 20):
    """Major Indian cities with lat/lng, for the parcel map."""
    return {"cities": search_cities(q, max(1, min(limit, 50))), "total": len(CITIES)}

@app.post("/api/parse-email")
def parse(payload: EmailIn):
    result = parse_email(payload.subject, payload.body, payload.sender,
                         html_body=payload.html, email_date=payload.email_date)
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
    conn.execute(
        "INSERT INTO parcels(id, tracking_id, courier, item, status, source,"
        " created_at, store, order_id, seller, quantity, amount, cod_amount,"
        " expected_delivery, email_subject, email_date, product_image_url)"
        " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (pid, p.tracking_id, p.courier, p.item, p.status, p.source, time.time(),
         p.store, p.order_id, p.seller, p.quantity, p.amount, p.cod_amount,
         p.expected_delivery, p.email_subject, p.email_date,
         p.product_image_url))
    conn.commit()
    return dict(conn.execute("SELECT * FROM parcels WHERE id=?", (pid,)).fetchone())

@app.patch("/api/parcels/{pid}")
def update_parcel(pid: str, p: ParcelIn):
    conn = db()
    cur = conn.execute(
        "UPDATE parcels SET status=?, item=COALESCE(?, item),"
        " store=COALESCE(?, store), order_id=COALESCE(?, order_id),"
        " seller=COALESCE(?, seller), quantity=COALESCE(?, quantity),"
        " amount=COALESCE(?, amount), cod_amount=COALESCE(?, cod_amount),"
        " expected_delivery=COALESCE(?, expected_delivery),"
        " email_subject=COALESCE(?, email_subject),"
        " email_date=COALESCE(?, email_date),"
        " product_image_url=COALESCE(?, product_image_url) WHERE id=?",
        (p.status, p.item, p.store, p.order_id, p.seller, p.quantity,
         p.amount, p.cod_amount, p.expected_delivery, p.email_subject,
         p.email_date, p.product_image_url, pid))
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

# --- Gmail OAuth + sync (read-only; secrets only in backend env vars) ---
# GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI live in
# Vercel env vars, never in the app or git. Tokens stay server-side in a
# /tmp session store; the browser gets a secure HttpOnly cookie and the
# app sends its session id as X-Trackly-Session (native apps don't share
# the browser cookie jar).

def _gmail_sid(request: Request):
    return (request.headers.get(gmail.SESSION_HEADER)
            or request.cookies.get(gmail.COOKIE_NAME))

def _gmail(fn):
    try:
        return fn()
    except gmail.GmailError as e:
        raise HTTPException(e.status, e.message)

def _callback_page(title: str, message: str, ok: bool) -> HTMLResponse:
    icon = "&#10003;" if ok else "!"
    page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>{_html.escape(title)} - Trackly</title>
<style>
  body{{margin:0;min-height:100vh;display:flex;align-items:center;
    justify-content:center;background:#000;color:#fff;
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}}
  .card{{max-width:420px;margin:24px;padding:36px 28px;text-align:center;
    border:1px solid #00E5FF;border-radius:24px;background:#000}}
  .icon{{width:64px;height:64px;margin:0 auto 20px;border-radius:50%;
    border:2px solid #00E5FF;color:#00E5FF;font-size:32px;
    display:flex;align-items:center;justify-content:center}}
  h1{{font-size:24px;margin:0 0 12px}} p{{color:#E0E0E0;line-height:1.6;margin:0}}
  .brand{{color:#00E5FF;font-weight:800;letter-spacing:2px;margin-bottom:24px}}
</style></head><body><div class="card">
<div class="brand">TRACKLY</div>
<div class="icon">{icon}</div>
<h1>{_html.escape(title)}</h1>
<p>{_html.escape(message)}</p>
<p style="margin-top:24px;color:#9E9E9E;font-size:12px">{COPYRIGHT}</p>
</div></body></html>"""
    return HTMLResponse(page, status_code=200 if ok else 400)

@app.get("/api/gmail/auth/start")
def gmail_start():
    return _gmail(gmail.start_auth)

@app.get("/api/gmail/auth/callback")
def gmail_callback(code: str = "", state: str = "", error: str = ""):
    if error:
        return _callback_page(
            "Gmail not connected",
            "Google sign-in was cancelled or denied. Go back to Trackly "
            "and tap Connect Gmail to try again.", ok=False)
    if not gmail.configured():
        return _callback_page("Gmail unavailable",
                              gmail.not_configured_message(), ok=False)
    if not code:
        return _callback_page(
            "Gmail not connected",
            "No authorization code from Google. Go back to Trackly and "
            "tap Connect Gmail to start again.", ok=False)
    try:
        sid = gmail.complete_auth(code, state)
    except gmail.GmailError as e:
        return _callback_page("Gmail not connected", e.message, ok=False)
    response = _callback_page(
        "Gmail connected",
        "All done. Go back to Trackly and tap Sync now - your shipping "
        "emails from the last 45 days will become parcels automatically.",
        ok=True)
    response.set_cookie(gmail.COOKIE_NAME, sid, max_age=gmail.SESSION_TTL,
                        httponly=True, secure=True, samesite="lax",
                        path="/api/gmail")
    return response

@app.get("/api/gmail/status")
def gmail_status(request: Request):
    return gmail.status(_gmail_sid(request))

@app.post("/api/gmail/logout")
def gmail_logout(request: Request):
    result = gmail.logout(_gmail_sid(request))
    response = JSONResponse(result)
    response.delete_cookie(gmail.COOKIE_NAME, path="/api/gmail")
    return response

@app.post("/api/gmail/sync")
def gmail_sync(request: Request):
    return _gmail(lambda: gmail.sync(_gmail_sid(request)))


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
