from __future__ import annotations
from typing import Optional
"""Dacovo backend. Run: uvicorn app.main:app --reload --port 8000

Production hardening: sliding-window rate limits (IP + session +
endpoint), tracking cache + concurrent-request dedupe, provider quota
guard, request-size caps, scanner-path blocking, locked CORS, security
headers, generic errors (no provider names/raw errors/stack traces),
minimal health, session-scoped parcel CRUD, privacy export/delete.
Secrets live only in backend env vars — never in the app or git.
"""
import html as _html
import hmac as _hmac
import os as _os
import re
import threading
import time
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse
from pydantic import BaseModel, Field, field_validator
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import auth as _auth, db as _db, gmail, mailer as _mailer, security, shipping, shiprocket, tracking, v14 as _v14
from .cities import CITIES, search_cities
from .parser import parse_email

COPYRIGHT = "© 2026 Aniruth Reddy. All rights reserved."
# Integration/API docs are not public pages: no Swagger/ReDoc/OpenAPI.
app = FastAPI(title="Dacovo", version="1.4.0", docs_url=None, redoc_url=None,
              openapi_url=None)
app.add_middleware(
    CORSMiddleware, allow_origins=security.cors_origins(),
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-Trackly-Session",
                   "X-Trackly-Client", "X-Trackly-Device-Secret", "X-Dacovo-Auth",
                   "Idempotency-Key", "X-Dacovo-Api-Key",
                   "X-Cron-Secret", "Authorization"],
    allow_credentials=False, max_age=600)

GENERIC = {
    400: "That request could not be completed. Please try again.",
    401: "Please connect Gmail again in Dacovo.",
    403: "That request is not allowed.",
    404: "Not found.",
    405: "Method not allowed.",
    409: "That already exists.",
    413: "That request is too large.",
    422: "Please check the details and try again.",
    429: "Too many requests. Please wait a bit and try again.",
    502: "The courier service is unavailable right now. Try again later.",
    503: "This feature is unavailable right now. Please try again later.",
}
# Safe, specific messages that may reach the user verbatim.
_SAFE_PREFIXES = (
    "Enter a valid tracking ID", "Choose a supported shipping partner",
    "No tracking ID found", "Parcel already tracked", "Parcel not found",
    "Gmail not connected", "Gmail session expired",
    "Gmail access expired", "Gmail connection is unavailable",
    "Live tracking is unavailable", "Select the courier",
    "Too many requests", "Please wait", "This sign-in link expired",
    "Enter a valid pincode or city", "Enter a valid email",
    "Password must be", "An account with this email",
    "Username or password is incorrect", "Email or recovery code is incorrect",
    "Please sign in", "Password or confirmation is incorrect",
    "This reset link is invalid",
)


def _safe_detail(status: int, detail) -> str:
    text = detail if isinstance(detail, str) else ""
    if any(text.startswith(p) for p in _SAFE_PREFIXES):
        return text[:300]
    return GENERIC.get(status, "Something went wrong. Please try again.")


@app.exception_handler(StarletteHTTPException)
async def _http_error(request, exc):
    return JSONResponse({"detail": _safe_detail(exc.status_code, exc.detail)},
                        status_code=exc.status_code,
                        headers=getattr(exc, "headers", None) or {})


@app.exception_handler(RequestValidationError)
async def _validation_error(request, exc):
    # Field names only — never echo submitted values back.
    fields = sorted({str(e["loc"][-1]) for e in exc.errors()
                     if e.get("loc")})
    detail = "Please check: " + ", ".join(fields) if fields else GENERIC[422]
    return JSONResponse({"detail": detail}, status_code=422)


@app.exception_handler(Exception)
async def _unhandled(request, exc):
    return JSONResponse({"detail": GENERIC[502]}, status_code=500)


def _json(status: int, detail: str, retry_after: int = 0) -> JSONResponse:
    headers = {"Retry-After": str(retry_after)} if retry_after else {}
    return JSONResponse({"detail": detail}, status_code=status,
                        headers=headers)


@app.middleware("http")
async def _guard(request: Request, call_next):
    path = request.url.path
    method = request.method.upper()
    ip = security.client_ip(request)
    template = security.path_template(path)

    def finish(response):
        for name, value in security.SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        if security.is_production():
            response.headers["Strict-Transport-Security"] = \
                security.SECURITY_HEADERS["Strict-Transport-Security"]
        response.headers["X-Request-Id"] = uuid.uuid4().hex[:16]
        _db.audit(ip, method, template, response.status_code)
        return response

    if method not in security.ALLOWED_METHODS:
        return finish(_json(405, GENERIC[405]))
    if security.is_scanner_path(path):
        return finish(_json(404, GENERIC[404]))
    if security.is_production() and \
            request.headers.get("x-forwarded-proto", "https") == "http":
        return finish(_json(403, "Use HTTPS."))
    # Request-size cap (declared length; model field caps cover the rest).
    length = request.headers.get("content-length")
    if length and length.isdigit() and \
            int(length) > security.body_limit(path):
        return finish(_json(413, GENERIC[413]))

    # Sliding-window rate limits: per IP, plus per session where present.
    route = security.route_class(method, path)
    sid = _gmail_sid(request)
    buckets = [(f"ip:{ip}:{route}", route)]
    if sid and route in ("gmail_sync", "privacy", "parcels_write",
                         "parcels_read", "parse", "tracking",
                         "tracking_batch"):
        buckets.append((f"session:{sid}:{route}", route))
    if route == "gmail_sync":
        buckets.append((f"ip:{ip}:gmail_sync_hour", "gmail_sync_hour"))
        if sid:
            buckets.append((f"session:{sid}:gmail_sync_hour",
                            "gmail_sync_hour"))
    for bucket, name in (buckets if security.rate_limits_enabled() else []):
        limit, window = security.limit_for(name)
        try:
            allowed, retry = _db.rate_limit_hit(bucket, limit, window)
        except Exception:
            allowed, retry = True, 0  # limiter outage must not kill API
        if not allowed:
            return finish(_json(
                429, f"Too many requests. Please wait {retry} seconds "
                     "and try again.", retry_after=retry))
    try:
        response = await call_next(request)
    except Exception:
        response = JSONResponse({"detail": GENERIC[502]}, status_code=500)
    return finish(response)


# --- validation models ------------------------------------------------------
def _clean_text(value, limit):
    if value is None:
        return None
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "",
                   str(value)).strip()
    return value[:limit] or None


class ParcelIn(BaseModel):
    tracking_id: str = Field(min_length=5, max_length=64)
    courier: str = Field(default="Other", max_length=40)
    item: Optional[str] = Field(default=None, max_length=300)
    status: str = Field(default="shipped", max_length=30)
    source: str = Field(default="manual", max_length=20)
    store: Optional[str] = Field(default=None, max_length=120)
    order_id: Optional[str] = Field(default=None, max_length=80)
    seller: Optional[str] = Field(default=None, max_length=160)
    quantity: Optional[int] = Field(default=None, ge=1, le=1000)
    amount: Optional[str] = Field(default=None, max_length=40)
    cod_amount: Optional[str] = Field(default=None, max_length=40)
    expected_delivery: Optional[str] = Field(default=None, max_length=80)
    email_subject: Optional[str] = Field(default=None, max_length=500)
    email_date: Optional[str] = Field(default=None, max_length=80)
    product_image_url: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("tracking_id")
    @classmethod
    def _tid(cls, v):
        return security.normalize_tracking_id(v)

    @field_validator("courier")
    @classmethod
    def _courier(cls, v):
        return security.normalize_courier(v)

    @field_validator("status")
    @classmethod
    def _status(cls, v):
        if v not in security.STATUSES:
            raise ValueError("status")
        return v

    @field_validator("source")
    @classmethod
    def _source(cls, v):
        if v not in security.SOURCES:
            raise ValueError("source")
        return v

    @field_validator("product_image_url")
    @classmethod
    def _image(cls, v):
        if v and not v.startswith("https://"):
            raise ValueError("product_image_url")
        return v


class EmailIn(BaseModel):
    subject: str = Field(default="", max_length=500)
    body: str = Field(default="", max_length=200_000)
    sender: str = Field(default="", max_length=320)
    html: str = Field(default="", max_length=300_000)
    email_date: Optional[str] = Field(default=None, max_length=80)


class TrackingTrackIn(BaseModel):
    trackingNumber: str = Field(min_length=5, max_length=64)
    courier: Optional[str] = Field(default=None, max_length=40)

    @field_validator("trackingNumber")
    @classmethod
    def _tid(cls, v):
        return security.normalize_tracking_id(v)

    @field_validator("courier")
    @classmethod
    def _courier(cls, v):
        return security.normalize_courier(v) if v else None


# --- public basics ----------------------------------------------------------
@app.get("/")
def root():
    return {"ok": True, "service": "Dacovo", "copyright": COPYRIGHT}


@app.get("/robots.txt")
def robots():
    return PlainTextResponse("User-agent: *\nDisallow: /\n")


@app.get("/api/health")
def health():
    # Minimal by design: booleans only, no config/provider/DB detail.
    return {"ok": True, "service": "Dacovo",
            "gmailConfigured": gmail.configured(),
            "persistent": _db.is_postgres(),
            "shiprocketConfigured": shiprocket.configured(),
            "traceConfigured": tracking.configured("trace"),
            "ship24Configured": tracking.configured("ship24"),
            "lastscannedConfigured": tracking.configured("lastscanned"),
            "emailResetConfigured": _mailer.configured(),
            "gmailCronConfigured": bool(_os.environ.get("CRON_SECRET")),
            "webPushConfigured": _v14.push_config()["webPushConfigured"],
            "pushSendingConfigured":
                _v14.push_config()["nativeSendingConfigured"]}


@app.get("/api/cities")
def cities(q: str = "", limit: int = 20):
    return {"cities": search_cities(q[:60], max(1, min(limit, 50))),
            "total": len(CITIES)}



class EstimateIn(BaseModel):
    origin: str = Field(min_length=2, max_length=60)
    destination: str = Field(min_length=2, max_length=60)
    weight_kg: float = Field(gt=0, le=100)
    length_cm: Optional[float] = Field(default=None, gt=0, le=300)
    width_cm: Optional[float] = Field(default=None, gt=0, le=300)
    height_cm: Optional[float] = Field(default=None, gt=0, le=300)
    parcel_type: str = Field(default="standard", max_length=20)
    cod: bool = False

    @field_validator("parcel_type")
    @classmethod
    def _ptype(cls, v):
        if v not in shipping.TYPE_MULT:
            raise ValueError("parcel_type")
        return v


@app.post("/api/shipping/estimate")
def shipping_estimate(payload: EstimateIn):
    try:
        return shipping.estimate(
            payload.origin, payload.destination, payload.weight_kg,
            payload.length_cm, payload.width_cm, payload.height_cm,
            payload.parcel_type, payload.cod)
    except ValueError as e:
        raise HTTPException(422, str(e))

class ServiceabilityIn(BaseModel):
    origin: str = Field(min_length=6, max_length=6)
    destination: str = Field(min_length=6, max_length=6)
    weight_kg: float = Field(default=1.0, gt=0, le=100)
    cod: bool = False


@app.post("/api/shipping/serviceability")
def shipping_serviceability(payload: ServiceabilityIn):
    # Same engine as estimator/compare/pickup: live Shiprocket when
    # configured and both are pincodes, else labelled local estimate.
    try:
        return shipping.estimate(payload.origin, payload.destination,
                                 payload.weight_kg, cod=payload.cod)
    except ValueError as e:
        raise HTTPException(422, str(e))


# --- session helpers ---------------------------------------------------------
# --- accounts: signup / signin / guest ------------------------------------
class SignupIn(BaseModel):
    name: str = Field(default="", max_length=80)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        if not _auth.valid_email(v):
            raise ValueError("Enter a valid email address.")
        return _auth.normalize_email(v)

    @field_validator("password")
    @classmethod
    def _pw(cls, v):
        if len(v) < 8 or not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must be 8+ characters with a letter and a number.")
        return v


class SigninIn(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class ResetPasswordIn(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    recovery_code: str = Field(min_length=8, max_length=64)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        # Generic: malformed email gets same shape as unknown account
        # at reset time; still validate format for a clean 422.
        if not _auth.valid_email(v):
            raise ValueError("Enter a valid email address.")
        return _auth.normalize_email(v)

    @field_validator("new_password")
    @classmethod
    def _pw(cls, v):
        if len(v) < 8 or not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must be 8+ characters with a letter and a number.")
        return v


class ForgotPasswordIn(BaseModel):
    email: str = Field(min_length=5, max_length=254)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        if not _auth.valid_email(v):
            raise ValueError("Enter a valid email address.")
        return _auth.normalize_email(v)


class ResetTokenIn(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=256)

    @field_validator("new_password")
    @classmethod
    def _pw(cls, v):
        if len(v) < 8 or not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must be 8+ characters with a letter and a number.")
        return v


class DeleteAccountIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)
    confirmation: str = Field(min_length=1, max_length=16)


def _auth_token(request: Request):
    return request.headers.get("x-dacovo-auth") or None


@app.post("/api/auth/signup")
def auth_signup(payload: SignupIn):
    try:
        return _auth.signup(payload.name, payload.email, payload.password)
    except ValueError:
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")


@app.post("/api/auth/signin")
def auth_signin(payload: SigninIn):
    result = _auth.signin(payload.email, payload.password)
    if not result:
        raise HTTPException(401, "Username or password is incorrect")
    return result


@app.post("/api/auth/reset-password")
def auth_reset_password(payload: ResetPasswordIn):
    # Rate-limited by the shared "auth" bucket in security.py.
    result = _auth.reset_password(payload.email, payload.recovery_code,
                                  payload.new_password)
    if not result:
        raise HTTPException(
            401, "Email or recovery code is incorrect. "
                 "Check the code you saved at signup and try again.")
    return result


@app.post("/api/auth/recovery-codes")
def auth_recovery_codes(request: Request):
    codes = _auth.regenerate_recovery_codes(_auth_token(request))
    if codes is None:
        raise HTTPException(401, "Please sign in again.")
    return {"recoveryCodes": codes}


@app.post("/api/auth/forgot-password")
def auth_forgot_password(payload: ForgotPasswordIn):
    # Always the same generic response (unknown email, known email,
    # provider down) — no account oracle. emailResetConfigured is a
    # server-setup boolean, identical for every caller, so the app can
    # honestly say "email reset isn't set up yet" when no Resend/SMTP
    # env is configured instead of pretending a link was sent.
    configured = _mailer.configured()
    if configured:
        token = _auth.request_password_reset(
            payload.email, _mailer.reset_ttl_seconds())
        if token:
            _mailer.send_password_reset(
                payload.email, _mailer.reset_link(token))
    return {"ok": True, "emailResetConfigured": configured,
            "message": "If an account exists for that email, a password "
                       "reset link is on its way. Check your inbox "
                       "(and spam) — it expires soon and works once."}


@app.post("/api/auth/reset-password-token")
def auth_reset_password_token(payload: ResetTokenIn):
    result = _auth.reset_password_with_token(
        payload.token, payload.new_password)
    if not result:
        raise HTTPException(
            401, "This reset link is invalid or has expired. "
                 "Request a new one from Forgot password.")
    return result


@app.get("/api/auth/me")
def auth_me(request: Request):
    user = _auth.user_for_token(_auth_token(request))
    if not user:
        raise HTTPException(401, "Please sign in again.")
    return {"user": user}


@app.post("/api/auth/signout")
def auth_signout(request: Request):
    _auth.signout(_auth_token(request))
    return {"ok": True}


@app.post("/api/auth/delete")
def auth_delete(payload: DeleteAccountIn, request: Request):
    # Password is re-hashed and constant-time compared server-side;
    # a mismatch never creates access. Only after that succeeds do we
    # also revoke/delete any Gmail session + server parcels tied to
    # this device session.
    if not _auth.delete_account(_auth_token(request), payload.password,
                                payload.confirmation):
        raise HTTPException(
            401, "Password or confirmation is incorrect.")
    sid = _gmail_sid(request)
    gmail_deleted = False
    if sid:
        try:
            gmail.delete_my_data(sid)
            gmail_deleted = True
        except Exception:
            gmail_deleted = False
    response = JSONResponse({"ok": True, "gmailDeleted": gmail_deleted})
    response.delete_cookie(gmail.COOKIE_NAME, path="/api")
    response.delete_cookie(gmail.COOKIE_NAME, path="/api/gmail")
    return response


def _gmail_sid(request: Request):
    sid = (request.headers.get(gmail.SESSION_HEADER)
           or request.cookies.get(gmail.COOKIE_NAME) or "")
    return sid[:128] or None


def _require_session(request: Request, connected: bool = False) -> str:
    sid = _gmail_sid(request)
    session = gmail.get_session(sid) if sid else None
    # Rotated tombstones and expired/revoked/tampered ids are all the
    # same generic 401 — no oracle for which case it was.
    if not sid or not session or session.get("rotated_to_enc") \
            or (connected and not session.get("connected")):
        raise HTTPException(401, "Gmail not connected. Tap Connect Gmail "
                                 "in Dacovo first.")
    # Cookie-only mutations need a custom header (CSRF defence); a
    # session header is itself proof the request came from the app.
    if request.method.upper() in ("POST", "PATCH", "DELETE") and \
            not request.headers.get(gmail.SESSION_HEADER) and \
            request.headers.get("x-trackly-client") != "app":
        raise HTTPException(403, GENERIC[403])
    return sid


def _gmail(fn):
    try:
        return fn()
    except gmail.GmailError as e:
        raise HTTPException(e.status, e.message)


@app.post("/api/parse-email")
def parse(payload: EmailIn, request: Request):
    _require_session(request, connected=True)
    result = parse_email(payload.subject, payload.body, payload.sender,
                         html_body=payload.html,
                         email_date=payload.email_date)
    if not result:
        raise HTTPException(422, "No tracking ID found in this email")
    result.pop("tracking_labelled", None)
    return result


# --- parcels: scoped to the owning session, never a public list -------------
def _public_parcel(row: dict) -> dict:
    return {k: v for k, v in row.items() if k != "owner_hash"}


@app.get("/api/parcels")
def list_parcels(request: Request):
    sid = _require_session(request)
    return [_public_parcel(p)
            for p in _db.parcels_for_owner(_db.hash_id(sid))]


@app.post("/api/parcels")
def add_parcel(p: ParcelIn, request: Request):
    sid = _require_session(request)
    owner = _db.hash_id(sid)
    with _db.connection() as conn:
        dup = conn.fetchone_dict(
            "SELECT * FROM parcels WHERE owner_hash=? AND tracking_id=?",
            (owner, p.tracking_id))
        if dup:
            # Idempotent create: same owner + tracking ID returns the
            # existing parcel instead of erroring or duplicating.
            return _public_parcel(dup)
        pid = uuid.uuid4().hex
        conn.execute(
            "INSERT INTO parcels(id, tracking_id, courier, item, status,"
            " source, created_at, store, order_id, seller, quantity,"
            " amount, cod_amount, expected_delivery, email_subject,"
            " email_date, product_image_url, owner_hash)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (pid, p.tracking_id, p.courier, _clean_text(p.item, 300),
             p.status, p.source, time.time(), _clean_text(p.store, 120),
             _clean_text(p.order_id, 80), _clean_text(p.seller, 160),
             p.quantity, _clean_text(p.amount, 40),
             _clean_text(p.cod_amount, 40),
             _clean_text(p.expected_delivery, 80),
             _clean_text(p.email_subject, 500),
             _clean_text(p.email_date, 80), p.product_image_url, owner))
        return _public_parcel(conn.fetchone_dict(
            "SELECT * FROM parcels WHERE id=? AND owner_hash=?",
            (pid, owner)))


@app.patch("/api/parcels/{pid}")
def update_parcel(pid: str, p: ParcelIn, request: Request):
    sid = _require_session(request)
    owner = _db.hash_id(sid)
    with _db.connection() as conn:
        cur = conn.execute(
            "UPDATE parcels SET status=?, item=COALESCE(?, item),"
            " store=COALESCE(?, store), order_id=COALESCE(?, order_id),"
            " seller=COALESCE(?, seller), quantity=COALESCE(?, quantity),"
            " amount=COALESCE(?, amount),"
            " cod_amount=COALESCE(?, cod_amount),"
            " expected_delivery=COALESCE(?, expected_delivery),"
            " email_subject=COALESCE(?, email_subject),"
            " email_date=COALESCE(?, email_date),"
            " product_image_url=COALESCE(?, product_image_url)"
            " WHERE id=? AND owner_hash=?",
            (p.status, _clean_text(p.item, 300), _clean_text(p.store, 120),
             _clean_text(p.order_id, 80), _clean_text(p.seller, 160),
             p.quantity, _clean_text(p.amount, 40),
             _clean_text(p.cod_amount, 40),
             _clean_text(p.expected_delivery, 80),
             _clean_text(p.email_subject, 500),
             _clean_text(p.email_date, 80), p.product_image_url,
             pid[:64], owner))
        if cur.rowcount == 0:
            raise HTTPException(404, "Parcel not found")
        return _public_parcel(conn.fetchone_dict(
            "SELECT * FROM parcels WHERE id=? AND owner_hash=?",
            (pid[:64], owner)))


@app.delete("/api/parcels/{pid}")
def delete_parcel(pid: str, request: Request):
    sid = _require_session(request)
    with _db.connection() as conn:
        cur = conn.execute(
            "DELETE FROM parcels WHERE id=? AND owner_hash=?",
            (pid[:64], _db.hash_id(sid)))
        if cur.rowcount == 0:
            raise HTTPException(404, "Parcel not found")
    return {"deleted": True}


# --- Gmail OAuth + sync -------------------------------------------------------
def _callback_page(title: str, message: str, ok: bool) -> HTMLResponse:
    icon = "&#10003;" if ok else "!"
    page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>{_html.escape(title)} - Dacovo</title>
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
<div class="brand">DACOVO</div>
<div class="icon">{icon}</div>
<h1>{_html.escape(title)}</h1>
<p>{_html.escape(message)}</p>
<p style="margin-top:24px;color:#9E9E9E;font-size:12px">{COPYRIGHT}</p>
</div></body></html>"""
    return HTMLResponse(page, status_code=200 if ok else 400)


def _device_secret(request: Request):
    secret = request.headers.get("x-trackly-device-secret", "")
    return secret[:128] or None


@app.get("/api/gmail/auth/start")
def gmail_start(request: Request):
    return _gmail(lambda: gmail.start_auth(_device_secret(request)))


@app.get("/api/gmail/auth/callback")
def gmail_callback(code: str = "", state: str = "", error: str = ""):
    if error or not code:
        return _callback_page(
            "Gmail not connected",
            "Google sign-in was cancelled or incomplete. Go back to "
            "Dacovo and tap Connect Gmail to try again.", ok=False)
    if not gmail.configured():
        return _callback_page("Gmail unavailable",
                              gmail.not_configured_message(), ok=False)
    try:
        sid = gmail.complete_auth(code[:512], state[:256])
    except gmail.GmailError as e:
        return _callback_page("Gmail not connected",
                              _safe_detail(e.status, e.message), ok=False)
    response = _callback_page(
        "Gmail connected",
        "All done. Go back to Dacovo and tap Sync now, then review "
        "which orders to add.", ok=True)
    response.set_cookie(gmail.COOKIE_NAME, sid, max_age=gmail.SESSION_TTL,
                        httponly=True, secure=True, samesite="lax",
                        path="/api")
    return response


@app.get("/api/gmail/status")
def gmail_status(request: Request):
    return gmail.status(_gmail_sid(request), _device_secret(request))


@app.post("/api/gmail/logout")
def gmail_logout(request: Request):
    if _gmail_sid(request):
        _require_session(request)
    result = gmail.logout(_gmail_sid(request))
    response = JSONResponse(result)
    response.delete_cookie(gmail.COOKIE_NAME, path="/api")
    response.delete_cookie(gmail.COOKIE_NAME, path="/api/gmail")
    return response


_sync_locks: dict = {}
_sync_locks_guard = threading.Lock()


@app.post("/api/gmail/sync")
def gmail_sync(request: Request):
    sid = _require_session(request, connected=True)
    # Dedupe concurrent syncs for one account (double-tap / retry storm).
    with _sync_locks_guard:
        lock = _sync_locks.setdefault(_db.hash_id(sid), threading.Lock())
    if not lock.acquire(blocking=False):
        raise HTTPException(429, "Too many requests. A sync is already "
                                 "running — please wait for it to finish.")
    try:
        return _gmail(lambda: gmail.sync(sid))
    finally:
        lock.release()


# --- privacy: export / delete my data (session-authenticated) ----------------
@app.get("/api/privacy/export")
def privacy_export(request: Request):
    sid = _require_session(request)
    session = gmail.get_session(sid) or {}
    return {
        "exportedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "account": {"email": session.get("email"),
                    "gmailConnected": bool(session.get("connected"))},
        "backendParcels": [_public_parcel(p) for p in
                           _db.parcels_for_owner(_db.hash_id(sid))],
        "note": "Parcels you added in the app are stored on your device; "
                "use Export in Settings to include them. Tokens and "
                "secrets are never exported.",
    }


@app.post("/api/privacy/delete")
def privacy_delete(request: Request):
    sid = _require_session(request)
    result = gmail.delete_my_data(sid)
    response = JSONResponse({"ok": True, **result})
    response.delete_cookie(gmail.COOKIE_NAME, path="/api")
    response.delete_cookie(gmail.COOKIE_NAME, path="/api/gmail")
    return response


# --- live tracking: cache + dedupe + quota guard ------------------------------
_tracking_locks: dict = {}
_tracking_locks_guard = threading.Lock()
CACHE_TTL = 12 * 60          # same parcel+courier: 12 minutes
NEGATIVE_CACHE_TTL = 2 * 60  # failed lookups: brief, stops hammering


def _public_tracking(result: dict) -> dict:
    """Strip provider internals before anything reaches the app."""
    out = {k: v for k, v in result.items()
           if k not in ("provider", "attempts", "note")}
    out["events"] = [{k: v for k, v in e.items() if k != "courierCode"}
                     for e in (result.get("events") or [])][:100]
    # Change-detection fingerprint (status/ETA/city/latest scan).
    out["fingerprint"] = tracking.fingerprint(out)
    return out


def _track_cached(tracking_number: str, courier: Optional[str]) -> dict:
    cache_key = f"{(courier or '').lower()}:{tracking_number}"
    cached = _db.tracking_cache_get(cache_key)
    if cached:
        status_code, payload = cached
        if status_code == 200:
            payload.setdefault("fingerprint", tracking.fingerprint(payload))
            return payload
        raise HTTPException(status_code, _safe_detail(status_code,
                                                      payload.get("detail")))
    with _tracking_locks_guard:
        lock = _tracking_locks.setdefault(cache_key, threading.Lock())
    with lock:  # concurrent identical lookups share one provider call
        cached = _db.tracking_cache_get(cache_key)
        if cached:
            status_code, payload = cached
            if status_code == 200:
                payload.setdefault("fingerprint",
                                   tracking.fingerprint(payload))
                return payload
            raise HTTPException(status_code,
                                _safe_detail(status_code,
                                             payload.get("detail")))
        # Global provider quota guard (only real provider calls count).
        limit, window = security.limit_for("provider_global")
        try:
            allowed, retry = _db.rate_limit_hit("global:provider",
                                                limit, window)
        except Exception:
            allowed, retry = True, 0
        if not allowed:
            raise HTTPException(
                429, f"Too many requests. Please wait {retry} seconds "
                     "and try again.")
        try:
            result = _public_tracking(
                tracking.track(tracking_number, courier_name=courier))
        except tracking.TrackingError as e:
            detail = _safe_detail(e.status, e.message)
            if e.status in (404, 422, 502, 503):
                _db.tracking_cache_set(cache_key, e.status,
                                       {"detail": detail},
                                       NEGATIVE_CACHE_TTL)
            raise HTTPException(e.status, detail)
        _db.tracking_cache_set(cache_key, 200, result, CACHE_TTL)
        return result


@app.post("/api/tracking/track")
def tracking_track(payload: TrackingTrackIn, request: Request):
    _per_parcel_limit(request, payload.trackingNumber)
    return _track_cached(payload.trackingNumber, payload.courier)


@app.get("/api/tracking/track/{tracking_number}")
def tracking_refresh(tracking_number: str, request: Request,
                     courier: Optional[str] = None):
    try:
        tid = security.normalize_tracking_id(tracking_number)
        partner = security.normalize_courier(courier) if courier else None
    except ValueError as e:
        raise HTTPException(422, str(e))
    _per_parcel_limit(request, tid)
    return _track_cached(tid, partner)


class RefreshBatchItem(BaseModel):
    trackingNumber: str = Field(min_length=5, max_length=64)
    courier: Optional[str] = Field(default=None, max_length=40)
    fingerprint: Optional[str] = Field(default=None, max_length=64)

    @field_validator("trackingNumber")
    @classmethod
    def _tid(cls, v):
        return security.normalize_tracking_id(v)

    @field_validator("courier")
    @classmethod
    def _courier(cls, v):
        return security.normalize_courier(v) if v else None


class RefreshBatchIn(BaseModel):
    # No min_length: auth must answer 401 before body validation
    # reveals anything to unauthenticated callers.
    items: list = Field(default_factory=list, max_length=20)


@app.post("/api/tracking/refresh-batch")
def tracking_refresh_batch(payload: RefreshBatchIn, request: Request):
    """Hourly refresh: session-scoped, rate-limited (10/hour), cached.

    The app sends the fingerprint it last saw per parcel; only parcels
    whose status/scan/city/ETA actually changed come back in full.
    Unchanged parcels return just their tracking number, so the app
    does not touch the UI or notify for them.
    """
    _require_session(request)
    if not payload.items:
        raise HTTPException(422, "Select the courier")
    items = []
    seen = set()
    for raw in payload.items:
        try:
            item = RefreshBatchItem(**raw) if isinstance(raw, dict) \
                else RefreshBatchItem(trackingNumber=str(raw))
        except Exception:
            continue  # invalid entry: skip, never echo it back
        key = f"{(item.courier or '').lower()}:{item.trackingNumber}"
        if key in seen:
            continue
        seen.add(key)
        items.append(item)
    changed, unchanged, errors = [], [], []
    for item in items:  # sequential: provider calls stay staggered
        try:
            result = _track_cached(item.trackingNumber, item.courier)
        except HTTPException as e:
            errors.append({"trackingNumber": item.trackingNumber,
                           "message": _safe_detail(e.status_code, e.detail)})
            continue
        fp = result.get("fingerprint") or tracking.fingerprint(result)
        if item.fingerprint and item.fingerprint == fp:
            unchanged.append(item.trackingNumber)
        else:
            changed.append({"trackingNumber": item.trackingNumber,
                            "fingerprint": fp, "result": result})
    return {"checkedAt": int(time.time()), "changed": changed,
            "unchanged": unchanged, "errors": errors}


def _per_parcel_limit(request: Request, tracking_number: str) -> None:
    limit, window = security.limit_for("tracking_id")
    bucket = f"ip:{security.client_ip(request)}:tracking:{tracking_number}"
    try:
        allowed, retry = _db.rate_limit_hit(bucket, limit, window)
    except Exception:
        allowed, retry = True, 0
    if not allowed:
        raise HTTPException(
            429, f"Too many requests. Please wait {retry} seconds "
                 "and try again.")


# --- v1.4.0: Gmail cron/review, push registration, cloud sync, seller,
# referral and team roles. External sending/booking stays honest: these
# endpoints store/queue/draft until provider accounts are configured. ---
class GmailAutoIn(BaseModel):
    enabled: bool = False


class GmailDecisionIn(BaseModel):
    decision: str = Field(max_length=20)


class PushRegisterIn(BaseModel):
    device_id: str = Field(min_length=8, max_length=128)
    platform: str = Field(max_length=20)
    subscription: dict = Field(default_factory=dict)


class PushUnregisterIn(BaseModel):
    device_id: str = Field(min_length=8, max_length=128)
    platform: str = Field(default="", max_length=20)


class CloudSyncIn(BaseModel):
    records: list = Field(default_factory=list, max_length=500)
    since: float = 0


class ApiKeyIn(BaseModel):
    name: str = Field(default="Seller key", max_length=80)


class SellerShipmentIn(BaseModel):
    trackingId: str = Field(min_length=5, max_length=64)
    courier: str = Field(default="Other", max_length=40)
    item: Optional[str] = Field(default=None, max_length=300)
    status: str = Field(default="created", max_length=30)
    amount: Optional[str] = Field(default=None, max_length=40)
    codAmount: Optional[str] = Field(default=None, max_length=40)
    customerCity: Optional[str] = Field(default=None, max_length=80)


class ReferralClaimIn(BaseModel):
    code: str = Field(min_length=4, max_length=20)


class TeamIn(BaseModel):
    name: str = Field(default="My team", max_length=80)


class TeamInviteIn(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    role: str = Field(default="member", max_length=20)


class TeamParcelIn(BaseModel):
    parcel: dict = Field(default_factory=dict)


def _require_user(request: Request) -> dict:
    user = _auth.user_for_token(_auth_token(request))
    if not user:
        raise HTTPException(401, "Please sign in again.")
    return user


@app.get("/api/gmail/auto-import")
def gmail_auto_status(request: Request):
    sid = _require_session(request, connected=True)
    return _v14.gmail_auto_status(_db.hash_id(sid))


@app.post("/api/gmail/auto-import")
def gmail_auto_set(payload: GmailAutoIn, request: Request):
    sid = _require_session(request, connected=True)
    return _v14.set_gmail_auto(_db.hash_id(sid), payload.enabled)


@app.get("/api/gmail/review-queue")
def gmail_review_queue(request: Request):
    sid = _require_session(request, connected=True)
    parcels = _v14.gmail_review_queue(_db.hash_id(sid))
    return {"parcels": parcels, "count": len(parcels),
            "reviewBeforeAdd": True}


@app.post("/api/gmail/review-queue/{tracking_id}/decision")
def gmail_review_decision(tracking_id: str, payload: GmailDecisionIn,
                          request: Request):
    sid = _require_session(request, connected=True)
    ok = _v14.decide_gmail_candidate(
        _db.hash_id(sid), tracking_id[:64], payload.decision)
    if not ok:
        raise HTTPException(404, "Parcel not found")
    return {"ok": True, "decision": payload.decision}


@app.get("/api/cron/gmail-auto-import")
@app.post("/api/cron/gmail-auto-import")
def cron_gmail_auto_import(request: Request):
    secret = (_os.environ.get("CRON_SECRET") or "").strip()
    if not secret:
        raise HTTPException(503, GENERIC[503])
    presented = (request.headers.get("x-cron-secret")
                 or request.headers.get("authorization", "")
                 .removeprefix("Bearer ").strip())
    if not presented or not _hmac.compare_digest(presented, secret):
        raise HTTPException(401, GENERIC[401])
    ran = queued = failed = 0
    for session_hash in _v14.due_gmail_auto_sessions():
        ran += 1
        try:
            result = gmail.sync_by_hash(session_hash)
            queued += _v14.queue_gmail_candidates(
                session_hash, result.get("parcels") or [])
            _v14.mark_gmail_auto_run(session_hash, True)
        except Exception:
            failed += 1
            _v14.mark_gmail_auto_run(session_hash, False)
    return {"ok": True, "sessionsRun": ran, "queuedForReview": queued,
            "failed": failed, "autoAdded": 0}


@app.get("/api/push/config")
def push_config(request: Request):
    user = _auth.user_for_token(_auth_token(request))
    device_id = (request.headers.get("x-trackly-device-id") or "")[:128]
    return _v14.push_status(user["id"] if user else None, device_id)


@app.post("/api/push/register")
def push_register(payload: PushRegisterIn, request: Request):
    user = _auth.user_for_token(_auth_token(request))
    try:
        return _v14.register_push(
            user["id"] if user else None, payload.device_id,
            payload.platform, payload.subscription)
    except ValueError:
        raise HTTPException(422, GENERIC[422])


@app.post("/api/push/unregister")
def push_unregister(payload: PushUnregisterIn):
    return _v14.unregister_push(payload.device_id, payload.platform)


@app.post("/api/cloud/sync/{kind}")
def cloud_sync(kind: str, payload: CloudSyncIn, request: Request):
    user = _require_user(request)
    try:
        return _v14.sync_records(
            user["id"], kind[:40], payload.records, payload.since)
    except (ValueError, TypeError):
        raise HTTPException(422, GENERIC[422])


@app.get("/api/cloud/records/{kind}")
def cloud_records(kind: str, request: Request):
    user = _require_user(request)
    try:
        records = _v14.list_records(user["id"], kind[:40])
    except ValueError:
        raise HTTPException(422, GENERIC[422])
    return {"records": records, "count": len(records)}


@app.get("/api/seller/dashboard")
def seller_dashboard(request: Request):
    user = _require_user(request)
    return _v14.seller_dashboard(user["id"])


@app.get("/api/seller/api-keys")
def seller_api_keys(request: Request):
    user = _require_user(request)
    return {"keys": _v14.list_api_keys(user["id"])}


@app.post("/api/seller/api-keys")
def seller_api_key_create(payload: ApiKeyIn, request: Request):
    user = _require_user(request)
    try:
        return _v14.create_api_key(user["id"], payload.name)
    except ValueError:
        raise HTTPException(409, GENERIC[409])


@app.delete("/api/seller/api-keys/{key_id}")
def seller_api_key_revoke(key_id: str, request: Request):
    user = _require_user(request)
    if not _v14.revoke_api_key(user["id"], key_id):
        raise HTTPException(404, "Not found.")
    return {"revoked": True}


def _require_api_key(request: Request) -> dict:
    raw = (request.headers.get("x-dacovo-api-key")
           or request.headers.get("authorization", "")
           .removeprefix("Bearer ").strip() or None)
    user = _v14.user_for_api_key(raw)
    if not user:
        raise HTTPException(401, "Please sign in again.")
    return user


@app.get("/api/seller/shipments")
def seller_shipments(request: Request):
    user = _require_api_key(request)
    records = [r for r in _v14.list_records(
        user["user_id"], "seller_shipment") if not r["deleted"]]
    return {"shipments": [r["payload"] for r in records]}


@app.post("/api/seller/shipments")
def seller_shipment_create(payload: SellerShipmentIn, request: Request):
    user = _require_api_key(request)
    tracking_id = security.normalize_tracking_id(payload.trackingId)
    record = {
        "trackingId": tracking_id,
        "courier": security.normalize_courier(payload.courier),
        "item": _clean_text(payload.item, 300),
        "status": payload.status[:30],
        "amount": _clean_text(payload.amount, 40),
        "codAmount": _clean_text(payload.codAmount, 40),
        "customerCity": _clean_text(payload.customerCity, 80),
        "source": "seller_api",
    }
    _v14.sync_records(user["user_id"], "seller_shipment", [{
        "key": tracking_id, "payload": record,
        "updatedAt": time.time(), "deleted": False}])
    return {"shipment": record}


@app.get("/api/referral")
def referral(request: Request):
    user = _require_user(request)
    return _v14.referral_for_user(user["id"])


@app.post("/api/referral/claim")
def referral_claim(payload: ReferralClaimIn, request: Request):
    user = _require_user(request)
    result = _v14.claim_referral(user["id"], payload.code)
    if not result.get("claimed") and not result.get("alreadyClaimed"):
        raise HTTPException(404, "Not found.")
    return result


@app.get("/api/teams")
def teams_list(request: Request):
    user = _require_user(request)
    return {"teams": _v14.list_teams(user)}


@app.post("/api/teams")
def teams_create(payload: TeamIn, request: Request):
    user = _require_user(request)
    return {"team": _v14.create_team(user, payload.name)}


@app.post("/api/teams/{team_id}/invite")
def teams_invite(team_id: str, payload: TeamInviteIn, request: Request):
    user = _require_user(request)
    try:
        result = _v14.invite_team_member(
            user, team_id[:64], payload.email, payload.role)
    except ValueError:
        raise HTTPException(422, GENERIC[422])
    if result is None:
        raise HTTPException(403, GENERIC[403])
    return result


@app.post("/api/teams/{team_id}/accept")
def teams_accept(team_id: str, request: Request):
    user = _require_user(request)
    if not _v14.accept_team_invite(user, team_id[:64]):
        raise HTTPException(404, "Not found.")
    return {"accepted": True}


@app.get("/api/teams/{team_id}/parcels")
def teams_parcels(team_id: str, request: Request):
    user = _require_user(request)
    records = _v14.team_parcels(user, team_id[:64])
    if records is None:
        raise HTTPException(403, GENERIC[403])
    return {"parcels": [r["payload"] for r in records
                        if not r["deleted"]]}


@app.post("/api/teams/{team_id}/parcels")
def teams_parcel_add(team_id: str, payload: TeamParcelIn,
                     request: Request):
    user = _require_user(request)
    try:
        result = _v14.upsert_team_parcel(user, team_id[:64], payload.parcel)
    except PermissionError:
        raise HTTPException(403, GENERIC[403])
    except ValueError:
        raise HTTPException(422, GENERIC[422])
    if result is None:
        raise HTTPException(403, GENERIC[403])
    return result
