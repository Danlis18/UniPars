"""Хто може отримати безкоштовну генерацію: відбитки пошти, пристрою й мережі (міграція 19).

Це базовий захист: він робить накрутку невигідною, а не неможливою. Нараховує лише services/billing.py."""
from __future__ import annotations

import hashlib
import hmac
import ipaddress
import re
from dataclasses import dataclass

from app.core.config import get_settings

DISPOSABLE = frozenset("""10minutemail.com 1secmail.com 1secmail.net 1secmail.org 20minutemail.com burnermail.io dispostable.com
emailondeck.com fakeinbox.com getairmail.com getnada.com guerrillamail.com guerrillamail.net guerrillamail.org grr.la inboxkitten.com
mail-temp.com mail.tm mailcatch.com maildrop.cc mailinator.com mailnesia.com minuteinbox.com moakt.com mohmal.com mytemp.email
sharklasers.com spamgourmet.com temp-mail.io temp-mail.org tempail.com tempinbox.com tempmail.com tempmail.dev tempmailo.com
throwawaymail.com tmpmail.org trashmail.com yopmail.com yopmail.fr""".split())
_DEVICE = re.compile(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", re.I)

MESSAGES = {
    "email": "Безкоштовну генерацію для цієї пошти вже використано.",
    "device": "Безкоштовну генерацію на цьому пристрої вже отримано з іншого акаунта.",
    "ip": "З цієї мережі сьогодні отримано забагато безкоштовних генерацій. Спробуйте завтра або через мобільний інтернет.",
    "disposable": "Для тимчасової пошти безкоштовна генерація недоступна.",
    "unknown_device": "Оновіть сторінку, щоб отримати безкоштовну генерацію.",
}


@dataclass(frozen=True)
class Client:
    email: str | None = None
    device: str | None = None
    ip: str | None = None


def client_of(request, email: str | None) -> Client:
    # X-Real-IP ставить проксі Railway; X-Forwarded-For не використовуємо, бо його може дописати сам клієнт
    return Client(email, request.headers.get("x-device-id"), request.headers.get("x-real-ip") or (request.client.host if request.client else None))


def normalize_email(email: str) -> str:
    """Одна скринька — одна адреса: a.b+test@googlemail.com і ab@gmail.com однакові."""
    local, _, domain = email.strip().lower().rpartition("@")
    local = local.split("+", 1)[0]
    if domain in ("gmail.com", "googlemail.com"):
        local, domain = local.replace(".", ""), "gmail.com"
    return f"{local}@{domain}"


def is_disposable(email: str) -> bool:
    parts = email.strip().lower().rpartition("@")[2].split(".")
    return any(".".join(parts[i:]) in DISPOSABLE for i in range(len(parts)))


def _network(ip: str) -> str | None:
    try:
        a = ipaddress.ip_address(ip.strip())
    except ValueError:
        return None
    if a.version == 6:
        if a.ipv4_mapped:
            return str(a.ipv4_mapped)
        return str(ipaddress.ip_network((a, 64), strict=False))  # один абонент має цілу /64
    return str(a)


def _mark(kind: str, value: str | None) -> str | None:
    if not value:
        return None
    st = get_settings()
    key = st.abuse_hash_secret or st.supabase_service_role_key or "demo"
    return hmac.new(key.encode(), f"{kind}:{value}".encode(), hashlib.sha256).hexdigest()


def fingerprint(c: Client) -> dict | str:
    """Відбитки для billing_claim_welcome або код відмови."""
    if c.email and is_disposable(c.email):
        return "disposable"
    if not c.device or not _DEVICE.fullmatch(c.device):
        return "unknown_device"
    return {"p_email": _mark("email", normalize_email(c.email)) if c.email else None,
            "p_device": _mark("device", c.device.lower()), "p_ip": _mark("ip", _network(c.ip or ""))}
