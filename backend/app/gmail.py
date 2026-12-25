from __future__ import annotations
from typing import Optional
"""Gmail OAuth + inbox sync for Dacovo (read-only).

Env (backend only, e.g. Vercel env vars — never in the app or git):
  GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI (default: the live Vercel callback)

Flow: /api/gmail/auth/start creates a pending session + CSRF state and
returns the Google consent URL. The browser callback exchanges the code
for tokens, stores them server-side in the database (Postgres when
DATABASE_URL is set, else ephemeral SQLite in /tmp) and sets a secure
HttpOnly cookie.
Native apps don't share the browser cookie jar, so the app also keeps the
session id and sends it as the X-Trackly-Session header; either works.
Tokens never leave the backend.
"""
import base64, datetime, email.utils, html, json, os, re, secrets, threading, time
import urllib.error, urllib.parse, urllib.request
from .parser import parse_email
from . import db as _db

DEFAULT_REDIRECT = "https://trackly-beta-three.vercel.app/api/gmail/auth/callback"
SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me"
COOKIE_NAME = "trackly_gmail_session"
SESSION_HEADER = "x-trackly-session"
STATE_TTL = 600          # 10 minutes to finish Google sign-in
SESSION_TTL = 60 * 60 * 24 * 30
SEARCH_QUERY = (
    "newer_than:45d (tracking OR shipped OR dispatched OR "
    '"out for delivery" OR delivered OR shipment OR parcel OR courier OR '
    "amazon OR flipkart OR myntra OR meesho OR delhivery OR bluedart OR "
    "dtdc OR ekart OR xpressbees OR shadowfax)"
)
MAX_MESSAGES = 50


class GmailError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def client_id() -> str:
    return (os.environ.get("GOOGLE_CLIENT_ID") or "").strip()


def client_secret() -> str:
    return (os.environ.get("GOOGLE_CLIENT_SECRET") or "").strip()


def redirect_uri() -> str:
    return (os.environ.get("GOOGLE_REDIRECT_URI") or "").strip() or DEFAULT_REDIRECT


def missing_env() -> list:
    missing = []
    if not client_id():
        missing.append("GOOGLE_CLIENT_ID")
    if not client_secret():
        missing.append("GOOGLE_CLIENT_SECRET")
    return missing


def configured() -> bool:
    if missing_env():
        return False
    # Production rule: persistent DB without token encryption at rest
    # means Gmail stays off rather than storing usable tokens plainly.
    if _db.is_postgres() and not _db.token_encryption_configured():
        return False
    return True


def not_configured_message() -> str:
    return "Gmail connection is unavailable right now. Please try again later."


# --- session store: Postgres if DATABASE_URL set, else SQLite /tmp -----
# Session/state ids are stored hashed; tokens encrypted at rest when
# TOKEN_ENCRYPTION_KEY is set (see app/db.py).
_lock = threading.Lock()
_legacy_imported = False


def _store_path() -> str:
    return (os.environ.get("TRACKLY_GMAIL_SESSIONS")
            or "/tmp/trackly_gmail_sessions.json")


def _import_legacy_json() -> None:
    """One-time: move pre-DB /tmp JSON sessions into SQLite so nobody
    is logged out by the upgrade. Skipped for Postgres (fresh start)."""
    global _legacy_imported
    if _legacy_imported or _db.is_postgres():
        return
    _legacy_imported = True
    path = _store_path()
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception:
        return
    now = time.time()
    try:
        for sid, session in (data.get("sessions") or {}).items():
            if session.get("expires", 0) > now:
                _db.save_session(sid, session)
        os.replace(path, path + ".migrated")
    except Exception:
        pass


def _sid_cipher():
    """Encrypt the raw session id in the short-lived pending-state row
    (sessions themselves are keyed by hash). Key derives from the
    Google client secret, which is always set when Gmail is on."""
    import hashlib
    from cryptography.fernet import Fernet
    key = base64.urlsafe_b64encode(
        hashlib.sha256(("trackly-sid:" + client_secret()).encode())
        .digest())
    return Fernet(key)


def _encrypt_sid(sid: str) -> str:
    try:
        return _sid_cipher().encrypt(sid.encode()).decode()
    except Exception:
        return ""


def _decrypt_sid(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    try:
        return _sid_cipher().decrypt(value.encode()).decode()
    except Exception:
        return None


def start_auth(device_secret: Optional[str] = None) -> dict:
    """Create a pending session + state, return the Google consent URL.

    The app presents a device secret it generated; only its hash is
    stored. On login the session id rotates, and the app claims the
    new id by presenting the same secret (fixation defence)."""
    if not configured():
        raise GmailError(503, not_configured_message())
    sid = secrets.token_urlsafe(32)
    state = secrets.token_urlsafe(32)
    with _lock:
        _import_legacy_json()
        _db.create_pending_session(
            sid, state, SESSION_TTL, STATE_TTL,
            sid_enc=_encrypt_sid(sid),
            device_secret_hash=_db.hash_id(device_secret)
            if device_secret else "")
    params = urllib.parse.urlencode({
        "client_id": client_id(),
        "redirect_uri": redirect_uri(),
        "response_type": "code",
        "scope": SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    })
    return {"authUrl": f"{AUTH_URL}?{params}", "sessionId": sid}


def _post_form(url: str, fields: dict) -> dict:
    body = urllib.parse.urlencode(fields).encode()
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return json.loads(resp.read(1_000_000).decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            payload = json.loads(e.read(65536).decode("utf-8", "replace"))
            detail = payload.get("error_description") or payload.get("error") or ""
        except Exception:
            pass
        if "invalid_client" in detail or e.code == 401:
            raise GmailError(502, "Google sign-in could not be completed. "
                             "Please try connecting Gmail again.")
        raise GmailError(502, "Google sign-in could not be completed. "
                             "Please try connecting Gmail again.")
    except Exception:  # network etc. — no raw error leaks
        raise GmailError(502, "Could not reach Google. Please try again.")


def exchange_code(code: str) -> dict:
    """Swap the OAuth code for tokens. Mocked in tests."""
    return _post_form(TOKEN_URL, {
        "code": code,
        "client_id": client_id(),
        "client_secret": client_secret(),
        "redirect_uri": redirect_uri(),
        "grant_type": "authorization_code",
    })


def refresh_tokens(refresh_token: str) -> dict:
    return _post_form(TOKEN_URL, {
        "refresh_token": refresh_token,
        "client_id": client_id(),
        "client_secret": client_secret(),
        "grant_type": "refresh_token",
    })


def complete_auth(code: str, state: str) -> str:
    """Validate state, exchange code, store tokens. Returns session id."""
    if not configured():
        raise GmailError(503, not_configured_message())
    if not code:
        raise GmailError(400, "No authorization code from Google. "
                         "Go back to Dacovo and tap Connect Gmail again.")
    sid = None
    with _lock:
        _import_legacy_json()
        entry = _db.consume_state(state) if state else None
        if entry:
            sid = _decrypt_sid(entry.get("sid_enc"))
    if state and not sid:
        raise GmailError(400, "This sign-in link expired or was already "
                         "used. Go back to Dacovo and tap Connect Gmail "
                         "again.")
    tokens = exchange_code(code)
    access = tokens.get("access_token")
    if not access:
        raise GmailError(502, "Google did not return an access token. "
                         "Try connecting again.")
    if not sid:  # direct browser visit without app session: cookie only
        sid = secrets.token_urlsafe(32)
    email = None
    try:
        email = gmail_get(access, "/profile").get("emailAddress")
    except GmailError:
        pass
    with _lock:
        previous = _db.get_session(sid) or {}
        session = {
            "connected": True,
            "access_token": access,
            # Google only sends a refresh token on first consent; keep old.
            "refresh_token": tokens.get("refresh_token")
                             or previous.get("refresh_token"),
            "token_expires": time.time() + int(tokens.get("expires_in", 3600)),
            "email": email,
            "created": previous.get("created") or time.time(),
            "expires": time.time() + SESSION_TTL,
            "device_secret_hash": previous.get("device_secret_hash"),
        }
        if previous.get("device_secret_hash"):
            # Rotate the session id on login: the pending id (which
            # travelled through the browser) stops working; the app
            # claims the new id with its device secret via status.
            new_sid = secrets.token_urlsafe(32)
            _db.rotate_session(sid, new_sid, session,
                               _encrypt_sid(new_sid))
            return new_sid
        _db.save_session(sid, session)
    return sid


def get_session(sid: Optional[str]) -> Optional[dict]:
    if not sid:
        return None
    with _lock:
        _import_legacy_json()
        return _db.get_session(sid)


def status(sid: Optional[str],
           device_secret: Optional[str] = None) -> dict:
    session = get_session(sid)
    # Rotated-session claim: app presents old id + its device secret,
    # receives the new id exactly once.
    if session and session.get("rotated_to_enc") and sid:
        with _lock:
            claimed_enc = _db.claim_rotated_session(sid, device_secret)
        new_sid = _decrypt_sid(claimed_enc)
        if new_sid:
            fresh = get_session(new_sid)
            connected = bool(fresh and fresh.get("connected"))
            return {"configured": configured(), "connected": connected,
                    "email": fresh.get("email") if connected else None,
                    "sessionId": new_sid,
                    "message": None if configured()
                    else not_configured_message()}
        session = None  # wrong/absent secret: generic not-connected
    connected = bool(session and session.get("connected"))
    return {"configured": configured(),
            "connected": connected,
            "email": session.get("email") if connected else None,
            "message": None if configured() else not_configured_message()}


def _access_token(sid: str, session: dict) -> str:
    if session.get("access_token") and \
            session.get("token_expires", 0) > time.time() + 60:
        return session["access_token"]
    refresh = session.get("refresh_token")
    if not refresh:
        raise GmailError(401, "Gmail session expired. Tap Connect Gmail "
                         "again in Dacovo.")
    tokens = refresh_tokens(refresh)
    access = tokens.get("access_token")
    if not access:
        raise GmailError(401, "Gmail session expired. Tap Connect Gmail "
                         "again in Dacovo.")
    with _lock:
        _db.update_access_token(
            sid, access,
            time.time() + int(tokens.get("expires_in", 3600)))
    return access


def logout(sid: Optional[str]) -> dict:
    session = get_session(sid)
    if sid:
        with _lock:
            _db.delete_session(sid)
    token = (session or {}).get("refresh_token") or \
        (session or {}).get("access_token")
    if token:
        try:  # best effort: revoke at Google too
            _post_form(REVOKE_URL, {"token": token})
        except Exception:
            pass
    return {"ok": True, "connected": False}


def delete_my_data(sid: Optional[str]) -> dict:
    """Revoke at Google (best effort), then delete session + backend
    parcels. Idempotent for an existing session."""
    session = get_session(sid)
    token = (session or {}).get("refresh_token") or \
        (session or {}).get("access_token")
    if token:
        try:
            _post_form(REVOKE_URL, {"token": token})
        except Exception:
            pass
    with _lock:
        return _db.delete_user_data(sid) if sid else {
            "parcelsDeleted": 0, "sessionDeleted": False,
            "statesDeleted": 0}


# --- Gmail API -------------------------------------------------------------
def gmail_get(access_token: str, path: str, params: Optional[dict] = None) -> dict:
    """GET a Gmail API path. Mocked in tests."""
    url = GMAIL_API + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read(1_000_000).decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            raise GmailError(401, "Gmail access expired or was revoked. "
                             "Tap Connect Gmail again in Dacovo.")
        raise GmailError(502, "Gmail is unavailable right now. "
                         "Please try Sync again later.")
    except GmailError:
        raise
    except Exception:
        raise GmailError(502, "Could not reach Gmail. Please try again.")


def _decode_body(data: str) -> str:
    try:
        padded = data + "=" * (-len(data) % 4)
        return base64.urlsafe_b64decode(padded).decode("utf-8", "replace")
    except Exception:
        return ""


def _strip_html(text: str) -> str:
    text = re.sub(r"(?is)<(script|style).*?>.*?</\1>", " ", text)
    text = re.sub(r"(?s)<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def _email_date(message: dict, headers: dict) -> Optional[str]:
    """ISO date from internalDate (preferred) or the Date header."""
    internal = message.get("internalDate")
    try:
        if internal:
            return datetime.datetime.fromtimestamp(
                int(internal) / 1000, datetime.timezone.utc).isoformat()
    except (TypeError, ValueError, OSError):
        pass
    raw = headers.get("date", "")
    if raw:
        try:
            parsed = email.utils.parsedate_to_datetime(raw)
            if parsed:
                return parsed.isoformat()
        except (TypeError, ValueError):
            return raw
    return None


def message_parts(message: dict) -> dict:
    """Subject/sender/body/HTML/date from a Gmail API full message."""
    payload = message.get("payload") or {}
    headers = {h.get("name", "").lower(): h.get("value", "")
               for h in payload.get("headers", [])}
    plain, rich_html = [], []

    def walk(part: dict) -> None:
        mime = part.get("mimeType", "")
        body = (part.get("body") or {}).get("data")
        if body and mime == "text/plain":
            plain.append(_decode_body(body))
        elif body and mime == "text/html":
            rich_html.append(_decode_body(body))
        for child in part.get("parts") or []:
            walk(child)

    walk(payload)
    html_body = "\n".join(rich_html)
    # Prefer plain text; HTML stripped to text is the fallback. Keep the
    # raw HTML too so the parser can find a product image.
    body = "\n".join(plain).strip() or _strip_html(html_body)
    snippet = message.get("snippet") or ""
    if snippet and snippet not in body:
        body = f"{snippet}\n{body}".strip()
    return {"subject": headers.get("subject", ""),
            "sender": headers.get("from", ""), "body": body,
            "html": html_body, "date": _email_date(message, headers)}


def message_text(message: dict) -> tuple:
    """(subject, sender, body_text) — back-compat wrapper."""
    parts = message_parts(message)
    return parts["subject"], parts["sender"], parts["body"]


# Fields merged across duplicate emails for one parcel: the newest email
# wins, older emails (often the order confirmation) fill the gaps.
_MERGE_FIELDS = ("item", "store", "order_id", "seller", "quantity",
                 "amount", "cod_amount", "expected_delivery",
                 "product_image_url", "origin_city", "destination_city",
                 "current_city", "email_subject", "email_date")

# --- Smart import: decide what is actually a parcel -----------------------
# Gmail is full of promos, invoices, confirmations and ancient deliveries.
# Only import an email when it clearly is a live shipment: recent, a clear
# tracking ID, a known courier/store, and real shipping intent.
MAX_EMAIL_AGE_DAYS = 45
MAX_DELIVERED_AGE_DAYS = 7
MIN_CONFIDENCE = 60

_INTENT = (
    "out for delivery", "arriving today", "arriving tomorrow", "delivered",
    "has shipped", "have shipped", "is shipped", "shipped", "dispatched",
    "on the way", "on its way", "in transit", "picked up", "pickup done",
    "shipment created", "label created", "ready for pickup",
    "not ready for pickup", "reached", "arrived at", "arrived in",
    "will be delivered", "delivery today", "expected delivery",
)
# Hard exclusions, checked mostly on the subject so footers ("return
# window", "unsubscribe") in real shipping mail do not kill a parcel.
_EXCLUDE_SUBJECT = (
    ("promo", ("sale", "% off", "offer", "coupon", "discount", "deal of",
               "newsletter", "price drop", "back in stock", "wishlist",
               "recommended for you", "shop now", "limited time")),
    ("return_refund", ("refund", "return pickup", "reverse pickup",
                       "return initiated", "return received", "exchange")),
    ("otp", ("otp", "verification code", "one-time password",
             "one time password", "verify your")),
    ("invoice", ("tax invoice", "invoice for", "your invoice", "e-invoice",
                 "payment receipt", "payment successful")),
)
_EXCLUDE_BODY = (
    ("return_refund", ("refund has been", "refund initiated",
                       "refund processed", "return pickup scheduled",
                       "reverse pickup", "pickup for your return")),
    ("otp", ("your otp is", "otp for delivery", "delivery otp",
             "verification code is")),
    ("invoice", ("tax invoice", "invoice attached")),
)
_CONFIRMATION = ("order placed", "order confirmed", "order confirmation",
                 "thank you for your order", "thanks for your order",
                 "we have received your order", "order received",
                 "your order is confirmed", "booking confirmed")
_STRONG_INTENT = ("out for delivery", "delivered", "has shipped", "shipped",
                  "dispatched", "on the way", "on its way", "in transit",
                  "arriving today", "picked up")


def _parse_date(value):
    if not value:
        return None
    try:
        parsed = datetime.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        try:
            parsed = email.utils.parsedate_to_datetime(str(value))
        except (TypeError, ValueError):
            return None
    if parsed and parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=datetime.timezone.utc)
    return parsed


def _age_days(value, now):
    parsed = _parse_date(value)
    if not parsed:
        return None
    return (now - parsed).total_seconds() / 86400.0


def _classify(subject, body, sender, parsed, now):
    """(confidence, skip_reason, is_enrichment_only) for one parsed email."""
    subj = (subject or "").lower()
    text = f"{subject}\n{body}".lower()
    age = _age_days(parsed.get("email_date"), now)
    if age is not None and age > MAX_EMAIL_AGE_DAYS:
        return 0, "old", False
    strong_subject = any(w in subj for w in _STRONG_INTENT)
    for reason, words in _EXCLUDE_SUBJECT:
        if any(w in subj for w in words):
            return 0, reason, False
    for reason, words in _EXCLUDE_BODY:
        if any(w in text for w in words) and not strong_subject:
            return 0, reason, False
    has_intent = any(w in text for w in _INTENT)
    is_confirmation = any(w in text for w in _CONFIRMATION)
    if is_confirmation and not any(w in text for w in _STRONG_INTENT):
        # Useful to enrich a shipped parcel, never a parcel by itself.
        return 0, "order_confirmation", True
    if not has_intent:
        return 0, "no_shipping_intent", False
    known = (parsed.get("courier") not in (None, "", "Other")
             or bool(parsed.get("store")))
    if not known:
        return 0, "unknown_courier", False
    score = 35 if parsed.get("tracking_labelled") else 25
    score += 20 if parsed.get("courier") not in (None, "", "Other") else 0
    score += 10 if parsed.get("store") else 0
    score += 25 if any(w in subj for w in _INTENT) else 15
    score += 10 if parsed.get("order_id") else 0
    score += 5 if parsed.get("item") else 0
    score += 5 if parsed.get("expected_delivery") else 0
    if score < MIN_CONFIDENCE:
        return score, "low_confidence", False
    if parsed.get("status") == "delivered" and age is not None \
            and age > MAX_DELIVERED_AGE_DAYS:
        return score, "old_delivered", False
    return score, None, False


def _display_item(parsed):
    """Never 'Parcel from email': product, else '<Store> order',
    else '<Courier> parcel'."""
    item = (parsed.get("item") or "").strip()
    if item and item.lower() != "parcel from email":
        return item
    if parsed.get("store"):
        return f"{parsed['store']} order"
    courier = parsed.get("courier")
    return f"{courier} parcel" if courier and courier != "Other" else "Parcel"


def _is_generic_display(item):
    low = (item or "").strip().lower()
    return (not low or low == "parcel from email" or low == "parcel"
            or low.endswith(" parcel") or low.endswith(" order"))


def _access_token_by_hash(session_hash: str, session: dict) -> str:
    if session.get("access_token") and \
            session.get("token_expires", 0) > time.time() + 60:
        return session["access_token"]
    refresh = session.get("refresh_token")
    if not refresh:
        raise GmailError(401, "Gmail session expired. Tap Connect Gmail "
                         "again in Dacovo.")
    tokens = refresh_tokens(refresh)
    access = tokens.get("access_token")
    if not access:
        raise GmailError(401, "Gmail session expired. Tap Connect Gmail "
                         "again in Dacovo.")
    with _lock:
        _db.update_access_token_by_hash(
            session_hash, access,
            time.time() + int(tokens.get("expires_in", 3600)))
    return access


def sync(sid: Optional[str], now=None) -> dict:
    if not configured():
        raise GmailError(503, not_configured_message())
    session = get_session(sid)
    if not session or not session.get("connected"):
        raise GmailError(401, "Gmail not connected. Tap Connect Gmail "
                         "in Dacovo first.")
    return _sync_core(session, _access_token(sid, session), now)


def sync_by_hash(session_hash: str, now=None) -> dict:
    """Cron entry point: the raw session id is never stored, so the
    scheduler works from the hashed session row + encrypted tokens."""
    if not configured():
        raise GmailError(503, not_configured_message())
    with _lock:
        _import_legacy_json()
        session = _db.get_session_by_hash(session_hash)
    if not session or not session.get("connected"):
        raise GmailError(401, "Gmail not connected.")
    return _sync_core(
        session, _access_token_by_hash(session_hash, session), now)


def _sync_core(session: dict, access: str, now=None) -> dict:
    now = now or datetime.datetime.now(datetime.timezone.utc)
    listing = gmail_get(access, "/messages", {
        "q": SEARCH_QUERY, "maxResults": MAX_MESSAGES})
    refs = listing.get("messages") or []
    skipped_reasons = {}

    def skip(reason):
        skipped_reasons[reason] = skipped_reasons.get(reason, 0) + 1

    # Group every email for one shipment (same tracking ID, or same order
    # ID) so a confirmation enriches its shipped parcel instead of
    # becoming a second, random parcel.
    groups, order_to_key = {}, {}
    for ref in refs:
        mid = ref.get("id")
        if not mid:
            continue
        try:
            message = gmail_get(access, f"/messages/{mid}",
                                {"format": "full"})
        except GmailError as e:
            if e.status == 401:
                raise
            skip("unreadable")
            continue
        parts = message_parts(message)
        parsed = parse_email(parts["subject"], parts["body"],
                             parts["sender"], html_body=parts["html"],
                             email_date=parts["date"])
        if not parsed:
            subj = parts["subject"].lower()
            reason = next((r for r, words in _EXCLUDE_SUBJECT
                           if any(w in subj for w in words)), "no_tracking_id")
            skip(reason)
            continue
        confidence, reason, enrichment = _classify(
            parts["subject"], parts["body"], parts["sender"], parsed, now)
        entry = {"parsed": parsed, "confidence": confidence,
                 "reason": reason, "enrichment": enrichment,
                 "age": _age_days(parsed.get("email_date"), now)}
        key = parsed["tracking_id"].upper()
        order_id = (parsed.get("order_id") or "").upper()
        if order_id and order_id in order_to_key \
                and order_to_key[order_id] != key:
            # Same order, different tracking ID in another email: one parcel.
            other = order_to_key[order_id]
            groups.setdefault(other, []).extend(groups.pop(key, []))
            key = other
        groups.setdefault(key, []).append(entry)
        if order_id:
            order_to_key[order_id] = key

    parcels = []
    for entries in groups.values():
        # Newest first; undated emails last.
        entries.sort(key=lambda e: (e["age"] is None, e["age"] or 0))
        candidates = [e for e in entries if not e["reason"]]
        if not candidates:
            skip(entries[0]["reason"] or "low_confidence")
            continue
        newest = entries[0]["parsed"]
        # Latest word is an old delivery: the parcel is long done, do not
        # resurrect it from an older 'shipped' email in the same group.
        if newest.get("status") == "delivered" \
                and entries[0]["age"] is not None \
                and entries[0]["age"] > MAX_DELIVERED_AGE_DAYS:
            skip("old_delivered")
            continue
        primary = candidates[0]
        merged = dict(primary["parsed"])
        for entry in entries:
            if entry is primary or entry["reason"] in (
                    "promo", "otp", "return_refund", "invoice", "old"):
                continue
            other = entry["parsed"]
            for field in _MERGE_FIELDS:
                if field == "item":
                    if other.get("item") and (
                            not merged.get("item")
                            or _is_generic_display(merged.get("item"))):
                        merged["item"] = other["item"]
                elif not merged.get(field) and other.get(field):
                    merged[field] = other[field]
            if merged.get("courier") in (None, "", "Other") \
                    and other.get("courier") not in (None, "", "Other"):
                merged["courier"] = other["courier"]
        parcels.append({
            "tracking_id": merged["tracking_id"],
            "courier": merged["courier"],
            "item": _display_item(merged),
            "status": merged["status"],
            "source": "email",
            "confidence": primary["confidence"],
            "store": merged.get("store"),
            "order_id": merged.get("order_id"),
            "seller": merged.get("seller"),
            "quantity": merged.get("quantity"),
            "amount": merged.get("amount"),
            "cod_amount": merged.get("cod_amount"),
            "expected_delivery": merged.get("expected_delivery"),
            "product_image_url": merged.get("product_image_url"),
            "origin_city": merged.get("origin_city"),
            "destination_city": merged.get("destination_city"),
            "current_city": merged.get("current_city"),
            "email_subject": merged.get("email_subject"),
            "email_date": merged.get("email_date"),
        })
    # Active first, delivered last; newest first within each.
    parcels.sort(key=lambda p: (
        p["status"] == "delivered",
        _age_days(p.get("email_date"), now) is None,
        _age_days(p.get("email_date"), now) or 0))
    skipped = sum(skipped_reasons.values())
    return {"ok": True, "email": session.get("email"),
            "scanned": len(refs), "count": len(parcels),
            "skipped": skipped, "skipped_reasons": skipped_reasons,
            "parcels": parcels}
