"""Оплата на monobank «Банку» за номером картки (PAYMENT_PROVIDER=jar).

1. checkout видає номер картки Банки, код (UP-7K3QX) і цілу суму: повну ціну, а коли її вже має
   чийсь неоплачений рахунок — на 1–5 ₴ меншу (350, 349, 348…). Переказ з іншого банку часто приходить
   без коментаря, і тоді оплату впізнаємо за сумою;
2. студент переказує гроші на картку, за можливості — з кодом у коментарі;
3. monobank надсилає webhook → backend сам читає виписку Банки (тілу webhook не довіряємо),
   записує кожне надходження в jar_transfers і зараховує оплату: за кодом (якщо суми досить)
   або, якщо коду немає, за точною сумою, коли вона належить рівно одному очікуваному платежу
   (billing_set_status — рівно один раз; одна транзакція банку — один платіж);
4. надходження без коду чи з меншою сумою адміністратор зіставляє вручну (Керування → Оплати).

monobank дозволяє читати виписку не частіше 1 разу на 60 с — тому синхронізація має спільний обмежувач.
"""
from __future__ import annotations

import re
import secrets
import threading
import time
from datetime import datetime, timezone

from fastapi import HTTPException

from app.core.config import get_settings
from app.repositories.store import Row, Store

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # без 0/O, 1/I — щоб код легко переписати
CODE_RE = re.compile(r"UP\s*-?\s*([A-Z0-9]{5})", re.I)
MIN_INTERVAL = 61  # секунд між запитами виписки (ліміт monobank — 60 с)
LOOKBACK = 3 * 86400  # виписку беремо за 3 доби: webhook міг загубитися

_lock = threading.Lock()
_last_fetch = float("-inf")  # «ще не читали»: не 0.0 — time.monotonic() на щойно запущеному сервері може бути < 61 с


def _client():
    from app.integrations.payments.mono_personal import MonoPersonal

    return MonoPersonal(get_settings().mono_personal_token)


def new_code(store: Store) -> str:
    while True:
        code = "UP-" + "".join(secrets.choice(ALPHABET) for _ in range(5))
        if not store.select("payments", [("invoice_id", "eq", code)], limit=1):
            return code


# кирилиця, схожа на латиницю: студенти часто набирають код українською розкладкою
_LOOKALIKE = str.maketrans("АВЕКМНОРСТХУІ", "ABEKMHOPCTXYI")


def find_code(comment: str | None) -> str | None:
    m = CODE_RE.search((comment or "").upper().translate(_LOOKALIKE))
    return f"UP-{m.group(1)}" if m else None


def card_number() -> str:
    d = get_settings().jar_card_digits
    return " ".join(d[i:i + 4] for i in range(0, len(d), 4)) if len(d) == 16 else ""


# Вибір суми й запис рахунку — неподільно: інакше два одночасні «Купити» отримали б однакову суму (сервер один)
checkout_lock = threading.Lock()
REUSE_AFTER = 86400  # раніше суму неоплаченого рахунку іншому не віддаємо, доки є вільні


def amounts(base_kop: int) -> list[int]:
    """Можливі суми рахунку: повна ціна й кілька менших, усі в цілих гривнях (знижка до 5 ₴, але не більше 10 %)."""
    top = base_kop // 100
    return [(top - k) * 100 for k in range(min(5, top // 10) + 1)]


def _created_ts(p: Row) -> float:
    return datetime.fromisoformat(str(p["created_at"])).timestamp()


def _recent_unpaid(store: Store) -> list[Row]:
    since = datetime.fromtimestamp(time.time() - LOOKBACK, timezone.utc).isoformat()
    return [p for p in store.select("payments", [("provider", "eq", "jar"), ("status", "neq", "success"), ("created_at", "gte", since)])
            if not p.get("provider_ref")]


def own_unpaid(store: Store, user_id: str, kind: str, quantity: int, base_kop: int) -> Row | None:
    """Власний неоплачений рахунок за ті самі генерації: повторне «Купити» не займає нову суму."""
    rows = [p for p in _recent_unpaid(store)
            if p["user_id"] == user_id and p["kind"] == kind and p["quantity"] == quantity and p["status"] == "created"
            and p["amount_kop"] in amounts(base_kop) and time.time() - _created_ts(p) < REUSE_AFTER]
    return max(rows, key=_created_ts) if rows else None


def pick_amount(store: Store, base_kop: int) -> int:
    """Найбільша вільна сума (повна ціна — першою). Коли вільних немає — найдавніша зі старших за добу, а інакше
    повна ціна: такий переказ без коду не вгадуємо, його зіставляє адміністратор."""
    last: dict[int, float] = {}
    for p in _recent_unpaid(store):
        last[p["amount_kop"]] = max(_created_ts(p), last.get(p["amount_kop"], 0))
    options = amounts(base_kop)
    for a in options:
        if a not in last:
            return a
    oldest = min(options, key=lambda a: last[a])
    return oldest if time.time() - last[oldest] >= REUSE_AFTER else options[0]


def pay_url(amount_kop: int, code: str) -> str:
    """Посилання на Банку з сумою й коментарем (a — сума в гривнях, t — коментар)."""
    from urllib.parse import quote

    base = get_settings().mono_jar_url.rstrip("/")
    amount = f"{amount_kop / 100:.2f}".rstrip("0").rstrip(".")
    return f"{base}?a={amount}&t={quote(code)}"


def sync(store: Store, *, wait: bool = False) -> int:
    """Перечитати виписку Банки й зарахувати оплати. Повертає кількість нових надходжень.
    wait=False — якщо ліміт monobank ще не минув, нічого не робить (для сторінки оплати, що опитує статус);
    wait=True — чекає, доки можна (для webhook у фоні)."""
    global _last_fetch
    st = get_settings()
    if not st.mono_personal_token or not st.mono_jar_id:
        return 0
    with _lock:
        left = MIN_INTERVAL - (time.monotonic() - _last_fetch)
        if left > 0:
            if not wait:
                return match_pending(store)
            time.sleep(left)
        _last_fetch = time.monotonic()
        now = int(time.time())
        items = _client().statement(st.mono_jar_id, now - LOOKBACK, now)
    new = 0
    known = {t["id"] for t in store.select("jar_transfers", [("id", "in", [str(i.get("id")) for i in items])])} if items else set()
    for it in items:
        tid = str(it.get("id") or "")
        if not tid or tid in known or int(it.get("amount") or 0) <= 0:
            continue  # лише надходження (поповнення Банки), кожне — один раз
        try:
            store.insert("jar_transfers", {
                "id": tid, "amount_kop": int(it["amount"]), "comment": (it.get("comment") or "")[:500],
                "counter_name": (it.get("counterName") or it.get("description") or "")[:200],
                "received_at": datetime.fromtimestamp(int(it.get("time") or now), timezone.utc).isoformat(),
                "payment_id": None, "matched_by": None, "matched_at": None})
            new += 1
        except Exception:
            pass  # паралельна синхронізація вже записала це надходження
    match_pending(store)
    return new


def _link(store: Store, transfer: Row, payment: Row, admin_id: str | None) -> bool:
    """Прив'язати надходження до платежу й зарахувати оплату (рівно один раз)."""
    from app.services.billing import set_status

    try:
        store.update("payments", {"id": payment["id"]}, {"provider_ref": transfer["id"]})
    except Exception:
        return False  # цю транзакцію вже використано для іншого платежу
    store.update("jar_transfers", {"id": transfer["id"]}, {"payment_id": payment["id"], "matched_by": admin_id,
                                                            "matched_at": datetime.now(timezone.utc).isoformat()})
    set_status(store, payment, "success")
    return True


def _by_code(store: Store, t: Row) -> Row | None:
    code = find_code(t.get("comment"))
    if not code:
        return None
    rows = store.select("payments", [("invoice_id", "eq", code), ("provider", "eq", "jar")], limit=1)
    p = rows[0] if rows else None
    if not p or p["status"] == "success" or p.get("provider_ref") or t["amount_kop"] < p["amount_kop"]:
        return None  # уже оплачено або сума менша — вирішує адміністратор
    return p


def _by_amount(store: Store, t: Row) -> Row | None:
    """Без коду — за точною сумою: лише якщо її має рівно один неоплачений платіж, створений до переказу (за 3 доби)."""
    code = find_code(t.get("comment"))
    if code and store.select("payments", [("invoice_id", "eq", code), ("provider", "eq", "jar")], limit=1):
        return None  # у коментарі код конкретного рахунку: гроші не можуть дістатися іншому
    received = datetime.fromisoformat(t["received_at"])
    since = (received.timestamp() - LOOKBACK)
    rows = [p for p in store.select("payments", [("provider", "eq", "jar"), ("amount_kop", "eq", t["amount_kop"])])
            if p["status"] != "success" and not p.get("provider_ref")
            and since <= datetime.fromisoformat(str(p["created_at"])).timestamp() <= received.timestamp() + 300]
    # рахунок, оплачений уже ПІСЛЯ цього переказу (напр. студент переказав удруге, з кодом), теж міг бути адресатом
    rivals = [p for p in store.select("payments", [("provider", "eq", "jar"), ("amount_kop", "eq", t["amount_kop"]), ("status", "eq", "success")])
              if p.get("applied_at") and datetime.fromisoformat(str(p["applied_at"])) > received
              and p.get("provider_ref") != t["id"]
              and since <= datetime.fromisoformat(str(p["created_at"])).timestamp() <= received.timestamp() + 300]
    return rows[0] if len(rows) == 1 and not rivals else None


def match_pending(store: Store) -> int:
    """Зарахувати оплати для нових надходжень: за кодом у коментарі, інакше — за унікальною точною сумою."""
    done = 0
    for t in store.select("jar_transfers", [("payment_id", "is_null", True)], order="received_at"):
        p = _by_code(store, t) or _by_amount(store, t)
        if p:
            done += _link(store, t, p, None)
    return done


def manual_match(store: Store, admin_id: str, transfer_id: str, payment_id: str) -> Row:
    t = store.get("jar_transfers", id=transfer_id)
    p = store.get("payments", id=payment_id)
    if not t or not p or p["provider"] != "jar":
        raise HTTPException(404, "Надходження або платіж не знайдено")
    if t.get("payment_id"):
        raise HTTPException(409, "Це надходження вже зараховано")
    if p["status"] == "success":
        raise HTTPException(409, "Цей платіж уже оплачено")
    if not _link(store, t, p, admin_id):
        raise HTTPException(409, "Не вдалося зіставити: транзакцію вже використано")
    return store.get("jar_transfers", id=transfer_id)
