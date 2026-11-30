"""Оплата на monobank «Банку» з кодом у коментарі: зарахування за випискою, webhook, ручне зіставлення, повернення.
monobank підмінено: FakeMono віддає виписку, яку задає тест."""
import dataclasses
import time

import pytest

from conftest import OLENA, as_user, did

from app.core import config
from app.services import billing, jar

TARAS = did("user:taras")  # адміністратор платформи в демо
SECRET = "s3cret-webhook-path-123456"


class FakeMono:
    def __init__(self):
        self.items, self.calls = [], 0

    def statement(self, account, from_ts, to_ts):
        self.calls += 1
        return list(self.items)

    def add(self, amount_kop, comment, tid=None):
        self.items.append({"id": tid or f"tx{len(self.items) + 1}", "time": int(time.time()), "amount": amount_kop,
                           "comment": comment, "counterName": "Олена К."})


@pytest.fixture
def mono(monkeypatch):
    st = dataclasses.replace(config.get_settings(), app_mode="supabase", payment_provider="jar",
                             mono_personal_token="tok", mono_jar_id="jar-1", mono_jar_url="https://send.monobank.ua/jar/AbC123", mono_jar_card="5375 4141 0000 1234",
                             mono_webhook_secret=SECRET, legal_name="Данило Л.", support_email="support@example.com")
    for mod in (config, billing, jar):
        monkeypatch.setattr(mod, "get_settings", lambda: st)
    fake = FakeMono()
    monkeypatch.setattr(jar, "_client", lambda: fake)
    monkeypatch.setattr(jar, "_last_fetch", float("-inf"))
    return fake


def checkout(client, kind="single", quantity=1):
    r = client.post("/api/billing/checkout", headers=as_user(OLENA), json={"kind": kind, "quantity": quantity})
    assert r.status_code == 201, r.text
    return r.json()


def test_checkout_gives_code_and_prefilled_jar_link(client, mono):
    b = client.get("/api/billing", headers=as_user(OLENA)).json()
    assert b["payments_available"] is True
    p = checkout(client)
    assert p["page_url"] == f"/billing/pay/{p['id']}" and p["status"] == "created"
    assert p["code"].startswith("UP-") and len(p["code"]) == 8
    assert p["jar_card"] == "5375 4141 0000 1234"
    assert p["amount_kop"] == 4700  # ціла сума, без копійок
    assert p["jar_url"] == jar.pay_url(p["amount_kop"], p["code"]) and p["jar_url"].endswith(f"&t={p['code']}")
    assert checkout(client)["id"] == p["id"]  # повторне «Купити» — той самий рахунок
    assert checkout(client, quantity=2)["id"] != p["id"]


def test_transfer_with_code_credits_once(client, mono, monkeypatch):
    p = checkout(client, "single", 2)
    # студент набрав код кириличною розкладкою й малими літерами
    mono.add(p["amount_kop"], "за звіт " + p["code"].lower().replace("a", "а").replace("p", "р"))
    assert client.get(f"/api/billing/payments/{p['id']}", headers=as_user(OLENA)).json()["status"] == "success"
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 2
    monkeypatch.setattr(jar, "_last_fetch", float("-inf"))
    jar.sync(__import__("app.core.deps", fromlist=["get_store"]).get_store())  # повторне читання виписки
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 2


def test_statement_read_at_most_once_a_minute(client, mono):
    p = checkout(client)
    for _ in range(5):  # сторінка оплати опитує статус кожні 2 с
        client.get(f"/api/billing/payments/{p['id']}", headers=as_user(OLENA))
    assert mono.calls == 1


def test_webhook_needs_secret_and_never_trusts_its_body(client, mono):
    p = checkout(client)
    assert client.get("/api/billing/mono-jar/webhook/wrong").status_code == 404
    assert client.get(f"/api/billing/mono-jar/webhook/{SECRET}").status_code == 200
    fake = {"type": "StatementItem", "data": {"account": "jar-1", "statementItem": {"id": "x", "amount": 4700, "comment": p["code"]}}}
    assert client.post("/api/billing/mono-jar/webhook/wrong", json=fake).status_code == 404
    assert client.post(f"/api/billing/mono-jar/webhook/{SECRET}", json=fake).status_code == 200
    # у справжній виписці такої операції немає — нічого не зараховано
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 0
    mono.add(p["amount_kop"], p["code"])
    jar._last_fetch = float("-inf")
    assert client.post(f"/api/billing/mono-jar/webhook/{SECRET}", json={}).status_code == 200
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 1


def test_underpaid_or_codeless_transfer_waits_for_admin(client, mono):
    p = checkout(client)
    mono.add(4000, p["code"], tid="short")
    mono.add(4200, "дякую!", tid="nocode")
    client.get(f"/api/billing/payments/{p['id']}", headers=as_user(OLENA))
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 0
    assert client.get("/api/admin/jar-transfers", headers=as_user(OLENA)).status_code == 403
    pending = {t["id"] for t in client.get("/api/admin/jar-transfers", headers=as_user(TARAS)).json()}
    assert pending == {"short", "nocode"}
    r = client.post("/api/admin/jar-transfers/nocode/match", headers=as_user(TARAS), json={"payment_id": p["id"]})
    assert r.status_code == 200 and r.json()["payment_id"] == p["id"] and r.json()["matched_by"] == TARAS
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 1
    again = client.post("/api/admin/jar-transfers/short/match", headers=as_user(TARAS), json={"payment_id": p["id"]})
    assert again.status_code == 409  # платіж уже оплачено


def test_jar_refund_is_completed_manually(client, mono):
    p = checkout(client, "single", 2)
    mono.add(p["amount_kop"], p["code"])
    client.get(f"/api/billing/payments/{p['id']}", headers=as_user(OLENA))
    r = client.post(f"/api/admin/payments/{p['id']}/refunds", headers=as_user(TARAS), json={"generations": 2, "reason": "запит"}).json()
    assert r["status"] == "pending"  # гроші адміністратор повертає переказом
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 0
    done = client.post(f"/api/admin/refunds/{r['id']}/complete", headers=as_user(TARAS), json={"success": True}).json()
    assert done["status"] == "success"


def test_jar_not_configured_means_no_payments(client, monkeypatch):
    st = dataclasses.replace(config.get_settings(), app_mode="supabase", payment_provider="jar")
    for mod in (config, billing, jar):
        monkeypatch.setattr(mod, "get_settings", lambda: st)
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["payments_available"] is False
    assert client.post("/api/billing/checkout", headers=as_user(OLENA), json={"kind": "single"}).status_code == 503


@pytest.mark.parametrize("comment,code", [("UP-7K3QX", "UP-7K3QX"), ("up 7k3qx дякую", "UP-7K3QX"),
                                          ("оплата UР-7К3QХ", "UP-7K3QX"), ("без коду", None)])
def test_code_recognition(comment, code):
    assert jar.find_code(comment) == code


def test_card_transfer_without_comment_matched_by_exact_amount(client, mono):
    p = checkout(client)
    other = checkout(client, quantity=2)
    mono.add(p["amount_kop"], "", tid="privat")  # переказ з іншого банку: коментар не дійшов
    client.get(f"/api/billing/payments/{p['id']}", headers=as_user(OLENA))
    assert client.get(f"/api/billing/payments/{p['id']}", headers=as_user(OLENA)).json()["status"] == "success"
    assert client.get(f"/api/billing/payments/{other['id']}", headers=as_user(OLENA)).json()["status"] == "created"
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 1


def test_unknown_amount_without_code_is_not_guessed(client, mono):
    checkout(client)
    client.post("/api/billing/checkout", headers=as_user(TARAS), json={"kind": "single"})
    mono.add(4500, "", tid="round")  # такої суми ніхто не має — чий це платіж, невідомо
    jar.sync(__import__("app.core.deps", fromlist=["get_store"]).get_store())
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 0
    assert {t["id"] for t in client.get("/api/admin/jar-transfers", headers=as_user(TARAS)).json()} == {"round"}


def test_without_webhook_balance_view_credits_waiting_payment(client, mono, monkeypatch):
    st = dataclasses.replace(jar.get_settings(), mono_webhook_secret="")  # webhook зайнятий іншим сервісом
    for mod in (config, billing, jar):
        monkeypatch.setattr(mod, "get_settings", lambda: st)
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["payments_available"] is True
    p = checkout(client)
    calls = mono.calls
    mono.add(p["amount_kop"], "")  # студент заплатив і закрив сторінку оплати
    b = client.get("/api/billing", headers=as_user(OLENA)).json()  # пізніше відкрив «Генерації»
    assert b["credits"] == 1 and mono.calls == calls + 1
    client.get("/api/billing", headers=as_user(OLENA))
    assert mono.calls == calls + 1  # немає неоплачених рахунків — виписку не читаємо
    assert client.post("/api/billing/mono-jar/webhook/anything").status_code == 404  # без секрету адреса вимкнена


def test_first_statement_read_right_after_server_start(client, mono, monkeypatch):
    # регресія: на щойно запущеному сервері time.monotonic() < 61 с — перше читання виписки не має блокуватися
    monkeypatch.setattr(jar, "_last_fetch", float("-inf"))
    monkeypatch.setattr(jar.time, "monotonic", lambda: 5.0)
    p = checkout(client)
    mono.add(p["amount_kop"], p["code"])
    assert client.get(f"/api/billing/payments/{p['id']}", headers=as_user(OLENA)).json()["status"] == "success"


# ---------- Суми для оплати під час піку ----------
def _store():
    from app.core.deps import get_store
    return get_store()


def invoice(amount, hours_ago=0.0, user="u", status="created", kind="single"):
    from datetime import datetime, timedelta, timezone
    return _store().insert("payments", {
        "user_id": user, "kind": kind, "quantity": 1, "amount_kop": amount, "provider": "jar", "status": status,
        "invoice_id": f"UP-{amount}-{user}", "applied_at": None,
        "created_at": (datetime.now(timezone.utc) - timedelta(hours=hours_ago)).isoformat()})


TAKEN = [4700, 4600, 4500, 4400, 4300]


def test_amounts_are_whole_and_the_discount_is_small():
    assert jar.amounts(35000) == [35000, 34900, 34800, 34700, 34600, 34500]
    assert jar.amounts(4700) == TAKEN and jar.amounts(1800) == [1800, 1700] and jar.amounts(500) == [500]
    assert all(a % 100 == 0 for a in jar.amounts(4750))


def test_many_open_invoices_do_not_stop_sales(client, mono):
    for i in range(100):
        invoice(TAKEN[i % 5], user=f"u{i}")
    assert checkout(client)["amount_kop"] == 4700


def test_reuses_the_oldest_amount_older_than_a_day(client, mono):
    for a in TAKEN:
        invoice(a, hours_ago=60 if a == 4500 else 30, user=f"u{a}")
    assert checkout(client)["amount_kop"] == 4500


@pytest.mark.parametrize("hours", [1, 30])
def test_transfer_for_a_shared_amount_is_never_guessed(client, mono, hours):
    for a in TAKEN:
        invoice(a, hours_ago=hours, user=f"u{a}")
    p = checkout(client)
    mono.add(p["amount_kop"], "", tid="late")  # чий переказ — старого власника суми чи нового?
    jar.sync(_store())
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 0
    mono.add(p["amount_kop"], p["code"], tid="code")  # з кодом сумнівів немає
    jar._last_fetch = float("-inf")
    jar.sync(_store())
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["credits"] == 1


def test_first_transfer_of_someone_who_paid_again_with_code_is_not_given_away(client, mono):
    p = checkout(client)
    invoice(p["amount_kop"], user="b")
    mono.add(p["amount_kop"], "", tid="first")
    jar.sync(_store())  # двоє з однаковою сумою — не вгадуємо
    mono.add(p["amount_kop"], p["code"], tid="second")
    mono.items[0]["time"] -= 60
    _store().update("jar_transfers", {"id": "first"}, {"received_at": "2026-01-01T00:00:00+00:00"})
    from datetime import datetime, timedelta, timezone
    _store().update("jar_transfers", {"id": "first"}, {"received_at": (datetime.now(timezone.utc) - timedelta(seconds=30)).isoformat()})
    jar._last_fetch = float("-inf")
    jar.sync(_store())
    jar.match_pending(_store())
    assert not _store().get("jar_transfers", id="first")["payment_id"]


def test_old_invoice_with_kopecks_is_not_offered_again_but_still_works(client, mono):
    old = invoice(4694, user=OLENA)
    assert checkout(client)["id"] != old["id"]
    mono.add(4694, "", tid="old")
    jar.sync(_store())
    assert _store().get("payments", id=old["id"])["status"] == "success"


def test_paid_failed_and_foreign_invoices_are_not_reused(client, mono):
    p = checkout(client)
    _store().update("payments", {"id": p["id"]}, {"status": "success"})
    q = checkout(client)
    assert q["id"] != p["id"]
    _store().update("payments", {"id": q["id"]}, {"status": "expired"})
    assert checkout(client)["id"] not in (p["id"], q["id"])
    r = client.post("/api/billing/checkout", headers=as_user(TARAS), json={"kind": "single"}).json()
    assert r["amount_kop"] != checkout(client)["amount_kop"]


def test_price_change_makes_a_new_invoice(client, mono, monkeypatch):
    p = checkout(client)
    st = dataclasses.replace(jar.get_settings(), price_single_kop=5700)
    for mod in (config, billing, jar):
        monkeypatch.setattr(mod, "get_settings", lambda: st)
    q = checkout(client)
    assert q["id"] != p["id"] and q["amount_kop"] == 5700


def test_parallel_checkouts_get_different_amounts(client, mono, monkeypatch):
    import threading
    s, real = _store(), jar.pick_amount
    monkeypatch.setattr(jar, "pick_amount", lambda *a: (real(*a), time.sleep(0.005))[0])
    svc = [billing.BillingService(s, f"user{i}") for i in range(5)]
    codes = iter(f"UP-{i:05d}" for i in range(100))
    monkeypatch.setattr(jar, "new_code", lambda _s: next(codes))
    res = []
    ts = [threading.Thread(target=lambda b=b: res.append(b.checkout("single")["amount_kop"])) for b in svc]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert sorted(res) == [4300, 4400, 4500, 4600, 4700]


def test_transfer_with_a_code_of_a_paid_invoice_never_goes_to_someone_else(client, mono):
    p = checkout(client)
    mono.add(p["amount_kop"], p["code"], tid="one")
    jar.sync(_store())
    other = invoice(p["amount_kop"], user="b")
    mono.add(p["amount_kop"], p["code"], tid="two")  # переказав двічі з тим самим кодом
    jar._last_fetch = float("-inf")
    jar.sync(_store())
    assert _store().get("payments", id=other["id"])["status"] == "created"
    assert not _store().get("jar_transfers", id="two")["payment_id"]


def test_history_shows_only_real_payments(client, mono):
    hist = lambda: client.get("/api/billing/history", headers=as_user(OLENA)).json()["payments"]
    p = checkout(client)
    assert hist() == []  # лише відкрив сторінку оплати
    mono.add(p["amount_kop"], p["code"])
    jar.sync(_store())
    assert [x["id"] for x in hist()] == [p["id"]]
