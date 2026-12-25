from __future__ import annotations
"""Production abuse controls for the Dacovo API.

Rate limits are sliding-window and keyed by hashed IP + session +
endpoint (see db.rate_limit_hit). Scanner paths get a plain 404.
Nothing here logs bodies, query strings, tracking IDs, or raw IPs.
"""
import os, re

# (limit, window_seconds) per route class, per IP; session-keyed classes
# also get a per-session bucket so one account cannot fan out over IPs.
LIMITS = {
    "health": (120, 60),
    "cities": (120, 60),
    "shipping_estimate": (30, 60),
    "gmail_auth": (5, 600),
    "auth": (10, 600),            # signup/signin brute-force guard       # start sign-in
    "gmail_callback": (10, 600),
    "gmail_sync": (3, 600),       # expensive: up to 50 Gmail fetches
    "gmail_sync_hour": (10, 3600),
    "gmail_status": (60, 60),
    "tracking": (30, 60),
    "tracking_batch": (10, 3600),  # hourly refresh: ~1/hour, headroom
    "tracking_id": (10, 60),      # same parcel hammered repeatedly
    "provider_global": (600, 3600),  # quota guard across all callers
    "parse": (10, 60),
    "parcels_read": (60, 60),
    "parcels_write": (30, 60),
    "privacy": (3, 3600),         # export / delete-my-data
    "account_sync": (60, 60),
    "seller_api": (120, 60),
    "cron": (10, 60),
    "default": (120, 60),
}

BODY_LIMITS = {  # bytes
    "parse": 512 * 1024,
    "sync": 512 * 1024,  # bounded again per-record in v14.sync_records
    "default": 32 * 1024,
}

_SCANNER = re.compile(
    r"(^|/)(\.env|\.git|\.aws|\.ssh|wp-admin|wp-login|wp-content|"
    r"phpmyadmin|adminer|actuator|solr|jenkins|xmlrpc|config\.php|"
    r"credentials|id_rsa|server-status|telescope|debug|console)(/|$|\.)"
    r"|\.(php|asp|aspx|jsp|cgi|sql|bak|old|swp|env|ini|conf|log)$",
    re.IGNORECASE)

ALLOWED_METHODS = {"GET", "POST", "PATCH", "DELETE", "HEAD", "OPTIONS"}

COURIERS = {
    "delhivery": "Delhivery", "blue dart": "Blue Dart", "bluedart": "Blue Dart",
    "dtdc": "DTDC", "ekart": "Ekart", "india post": "India Post",
    "indiapost": "India Post", "amazon": "Amazon",
    "amazon shipping": "Amazon", "flipkart": "Flipkart",
    "shiprocket": "Shiprocket", "st courier": "ST Courier",
    "professional couriers": "Professional Couriers",
    "franch express": "Franch Express", "akr": "AKR Express",
    "akr express": "AKR Express", "shree maruti": "Shree Maruti",
    "xpressbees": "Xpressbees", "shadowfax": "Shadowfax", "other": "Other",
}
STATUSES = {"ordered", "shipped", "out_for_delivery", "delivered", "exception"}
SOURCES = {"manual", "email"}

_TRACKING_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{4,49}$")


def env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, "") or default)
    except ValueError:
        return default


def limit_for(name: str):
    limit, window = LIMITS[name]
    override = env_int(f"RATE_LIMIT_{name.upper()}", 0)
    return (override if override > 0 else limit), window


def is_scanner_path(path: str) -> bool:
    return bool(_SCANNER.search(path or "/"))


def client_ip(request) -> str:
    """Real client IP behind Vercel/Cloud Run proxies.

    Only the first X-Forwarded-For hop set by the platform edge is
    trusted in production; locally the socket address is used.
    """
    if os.environ.get("VERCEL") or os.environ.get("K_SERVICE"):
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[0].strip()[:64]
        real = request.headers.get("x-real-ip", "")
        if real:
            return real.strip()[:64]
    return (request.client.host if request.client else "unknown")[:64]


def path_template(path: str) -> str:
    """Route shape for audit logs — IDs replaced, no query string."""
    parts = []
    for part in (path or "/").split("/"):
        if not part:
            continue
        if len(part) >= 8 and re.search(r"\d", part):
            parts.append("{id}")
        else:
            parts.append(part[:40])
    return "/" + "/".join(parts)


def route_class(method: str, path: str) -> str:
    if path in ("/", "/robots.txt", "/api/health"):
        return "health"
    if path == "/api/cities":
        return "cities"
    if path in ("/api/shipping/estimate", "/api/shipping/serviceability"):
        return "shipping_estimate"
    if path.startswith("/api/auth/"):
        return "auth"
    if path == "/api/gmail/auth/start":
        return "gmail_auth"
    if path == "/api/gmail/auth/callback":
        return "gmail_callback"
    if path == "/api/gmail/sync":
        return "gmail_sync"
    if path == "/api/gmail/status":
        return "gmail_status"
    if path.startswith("/api/privacy/"):
        return "privacy"
    if path == "/api/tracking/refresh-batch":
        return "tracking_batch"
    if path.startswith("/api/tracking/"):
        return "tracking"
    if path == "/api/parse-email":
        return "parse"
    if path.startswith("/api/parcels"):
        return "parcels_read" if method == "GET" else "parcels_write"
    if path.startswith("/api/cron/"):
        return "cron"
    if path.startswith("/api/seller/") or path.startswith("/api/teams"):
        return "seller_api"
    if path.startswith(("/api/cloud/", "/api/push/", "/api/referral")):
        return "account_sync"
    if path.startswith("/api/gmail/auto-import") or \
            path.startswith("/api/gmail/review-queue"):
        return "gmail_status"
    return "default"


def body_limit(path: str) -> int:
    if path == "/api/parse-email":
        return BODY_LIMITS["parse"]
    if path.startswith("/api/cloud/sync"):
        return BODY_LIMITS["sync"]
    return BODY_LIMITS["default"]


def normalize_tracking_id(value: str) -> str:
    cleaned = re.sub(r"[\s_]+", "", (value or "").strip()).upper()
    if not _TRACKING_RE.match(cleaned):
        raise ValueError("Enter a valid tracking ID (5-50 letters/numbers).")
    return cleaned


def normalize_courier(value) -> str:
    courier = COURIERS.get((value or "Other").strip().lower())
    if not courier:
        raise ValueError("Choose a supported shipping partner.")
    return courier


def is_production() -> bool:
    return bool(os.environ.get("VERCEL") or os.environ.get("K_SERVICE")
                or os.environ.get("ENVIRONMENT", "").lower()
                in ("production", "prod"))


def cors_origins() -> list:
    """Locked CORS: native apps need none. Only explicitly configured
    web origins (comma-separated CORS_ORIGINS) are allowed."""
    raw = os.environ.get("CORS_ORIGINS", "")
    return [o.strip() for o in raw.split(",")
            if o.strip().startswith("https://")]


SECURITY_HEADERS = {
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; "
                               "base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), "
                          "payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "no-store",
}


def rate_limits_enabled() -> bool:
    # Test/local escape hatch only; production always limits.
    if is_production():
        return True
    return os.environ.get("TRACKLY_RATE_LIMITS", "").lower() != "off"
