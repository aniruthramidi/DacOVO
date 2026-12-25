from __future__ import annotations
"""Outbound email for password-reset links (Resend or SMTP).

Configured only via backend env vars — never in the app or git:
  Resend: RESEND_API_KEY + MAIL_FROM (verified domain sender)
  SMTP:   SMTP_HOST + MAIL_FROM (+ SMTP_PORT, SMTP_USERNAME,
          SMTP_PASSWORD, SMTP_SSL=true for implicit TLS/465;
          default STARTTLS on 587)
  APP_BASE_URL: link base (default the PWA origin)
  RESET_TOKEN_TTL_MINUTES: link lifetime (default 60)
With neither provider set, configured() is False and the API says so
honestly instead of pretending a link was sent. Reset links/tokens
are never logged. Python 3.9 compatible.
"""
import json
import os
import smtplib
import urllib.error
import urllib.request
from email.message import EmailMessage
from typing import Optional

DEFAULT_BASE_URL = "https://trackly-pwa.vercel.app"


def _env(name: str) -> str:
    return (os.environ.get(name) or "").strip()


def mail_from() -> str:
    return _env("MAIL_FROM") or _env("SMTP_FROM")


def provider() -> Optional[str]:
    if _env("RESEND_API_KEY") and mail_from():
        return "resend"
    if _env("SMTP_HOST") and mail_from():
        return "smtp"
    return None


def configured() -> bool:
    return provider() is not None


def app_base_url() -> str:
    return (_env("APP_BASE_URL") or DEFAULT_BASE_URL).rstrip("/")


def reset_ttl_seconds() -> int:
    try:
        minutes = int(_env("RESET_TOKEN_TTL_MINUTES") or "60")
    except ValueError:
        minutes = 60
    return max(5, min(minutes, 1440)) * 60


def reset_link(token: str) -> str:
    return "%s/reset-password?token=%s" % (app_base_url(), token)


def _subject() -> str:
    return "Reset your Dacovo password"


def _body(link: str) -> str:
    minutes = reset_ttl_seconds() // 60
    return (
        "Hi,\n\n"
        "Someone asked to reset the password for your Dacovo account.\n"
        "Open this link to choose a new password (valid for %d minutes, "
        "single use):\n\n%s\n\n"
        "If this wasn't you, ignore this email — your password stays "
        "unchanged. Never share this link with anyone; Dacovo will "
        "never ask for it, your password, or a delivery OTP.\n\n"
        "— Dacovo · Every parcel, tracked.\n" % (minutes, link))


def send_password_reset(email: str, link: str) -> bool:
    """Send via the configured provider. False = not configured or
    delivery failed; callers keep the response generic either way."""
    kind = provider()
    if kind == "resend":
        return _send_resend(email, link)
    if kind == "smtp":
        return _send_smtp(email, link)
    return False


def _send_resend(email: str, link: str) -> bool:
    payload = json.dumps({
        "from": mail_from(), "to": [email],
        "subject": _subject(), "text": _body(link),
    }).encode()
    req = urllib.request.Request(
        "https://api.resend.com/emails", data=payload, method="POST",
        headers={"Authorization": "Bearer " + _env("RESEND_API_KEY"),
                 "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return 200 <= resp.status < 300
    except Exception:
        return False


def _send_smtp(email: str, link: str) -> bool:
    msg = EmailMessage()
    msg["From"] = mail_from()
    msg["To"] = email
    msg["Subject"] = _subject()
    msg.set_content(_body(link))
    host = _env("SMTP_HOST")
    use_ssl = _env("SMTP_SSL").lower() in ("1", "true", "yes")
    try:
        port = int(_env("SMTP_PORT") or ("465" if use_ssl else "587"))
    except ValueError:
        port = 465 if use_ssl else 587
    try:
        if use_ssl:
            server = smtplib.SMTP_SSL(host, port, timeout=15)
        else:
            server = smtplib.SMTP(host, port, timeout=15)
        with server:
            if not use_ssl:
                server.starttls()
            username = _env("SMTP_USERNAME")
            if username:
                server.login(username, _env("SMTP_PASSWORD"))
            server.send_message(msg)
        return True
    except Exception:
        return False
